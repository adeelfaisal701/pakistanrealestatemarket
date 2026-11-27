import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { User, UserAccountStatus, UserRole } from '../users/schemas/user.schema';
import { SendRequirementMessageDto } from './dto/send-requirement-message.dto';
import { ClientRequirement, ClientRequirementStatus } from './schemas/client-requirement.schema';
import { RequirementConversation } from './schemas/requirement-conversation.schema';
import { RequirementMessage } from './schemas/requirement-message.schema';

const PAGE_SIZE = 30;
const activeStatus = { $in: [UserAccountStatus.ACTIVE, null] };
type WithId<T> = T & { _id: Types.ObjectId };

function duplicateKey(error: unknown) {
  return !!error && typeof error === 'object' && 'code' in error && error.code === 11000;
}

function participantFilter(userId: Types.ObjectId) {
  return { $or: [{ buyerId: userId }, { initiatorId: userId }] };
}

function conversationView(conversation: WithId<RequirementConversation>, userId: string) {
  return {
    id: String(conversation._id),
    requirementId: String(conversation.requirementId),
    isOwner: String(conversation.buyerId) === userId,
    createdAt: conversation.createdAt,
  };
}

function messageView(message: WithId<RequirementMessage>, userId: string) {
  return {
    id: String(message._id),
    text: message.text,
    createdAt: message.createdAt,
    isMine: String(message.senderId) === userId,
  };
}

@Injectable()
export class RequirementChatService {
  constructor(
    @InjectModel(RequirementConversation.name) private readonly conversations: Model<RequirementConversation>,
    @InjectModel(RequirementMessage.name) private readonly messages: Model<RequirementMessage>,
    @InjectModel(ClientRequirement.name) private readonly requirements: Model<ClientRequirement>,
    @InjectModel(User.name) private readonly users: Model<User>,
  ) {}

  async open(requirementId: string, userId: string) {
    const requirement = await this.findPublishedRequirement(new Types.ObjectId(requirementId));
    if (!requirement?.buyerId) throw new NotFoundException('Requirement not available.');
    if (requirement.buyerId.equals(userId)) {
      throw new ConflictException('You cannot start a conversation with yourself.');
    }
    const initiatorId = new Types.ObjectId(userId);
    await this.assertActiveParticipants(requirement.buyerId, initiatorId);
    const pair = { requirementId: requirement._id, initiatorId };
    const existing = await this.conversations.findOne(pair).lean().exec();
    if (existing) {
      if (!existing.buyerId.equals(requirement.buyerId)) throw this.unavailable();
      return conversationView(existing, userId);
    }
    try {
      const created = await this.conversations.create({ ...pair, buyerId: requirement.buyerId });
      return conversationView(created, userId);
    } catch (error) {
      if (!duplicateKey(error)) throw error;
      const concurrent = await this.conversations.findOne({ ...pair, buyerId: requirement.buyerId }).lean().exec();
      if (!concurrent) throw this.unavailable();
      return conversationView(concurrent, userId);
    }
  }

  async inbox(userId: string, cursor?: string) {
    const page = await this.conversations.find({
      ...participantFilter(new Types.ObjectId(userId)),
      ...(cursor ? { _id: { $lt: new Types.ObjectId(cursor) } } : {}),
    }).sort({ _id: -1 }).limit(PAGE_SIZE + 1).lean().exec();
    const rows = page.slice(0, PAGE_SIZE);
    if (!rows.length) return { items: [], nextCursor: null };
    const [requirements, users] = await Promise.all([
      this.requirements.find({
        _id: { $in: rows.map(row => row.requirementId) },
        status: ClientRequirementStatus.PUBLISHED,
      }).select('_id buyerId propertyType purpose').lean().exec(),
      this.users.find({
        _id: { $in: rows.flatMap(row => [row.buyerId, row.initiatorId]) },
        accountStatus: activeStatus,
      }).select('_id role').lean().exec(),
    ]);
    const byRequirement = new Map(requirements.map(requirement => [String(requirement._id), requirement]));
    const byUser = new Map(users.map(user => [String(user._id), user.role]));
    const items = rows.flatMap(row => {
      const requirement = byRequirement.get(String(row.requirementId));
      if (!requirement?.buyerId?.equals(row.buyerId) ||
          byUser.get(String(row.buyerId)) !== UserRole.BUYER ||
          !byUser.has(String(row.initiatorId))) return [];
      return [{ ...conversationView(row, userId), propertyType: requirement.propertyType, purpose: requirement.purpose }];
    });
    return { items, nextCursor: page.length > PAGE_SIZE ? String(rows[rows.length - 1]._id) : null };
  }

  async read(conversationId: string, userId: string, cursor?: string) {
    const conversation = await this.findAccessibleConversation(conversationId, userId);
    const page = await this.messages.find({
      conversationId: conversation._id,
      ...(cursor ? { _id: { $lt: new Types.ObjectId(cursor) } } : {}),
    }).sort({ _id: -1 }).limit(PAGE_SIZE + 1).lean().exec();
    const items = page.slice(0, PAGE_SIZE).map(message => messageView(message, userId));
    return {
      ...conversationView(conversation, userId),
      items,
      nextCursor: page.length > PAGE_SIZE ? items[items.length - 1].id : null,
    };
  }

  async send(conversationId: string, userId: string, dto: SendRequirementMessageDto) {
    const conversation = await this.findAccessibleConversation(conversationId, userId);
    const key = {
      conversationId: conversation._id,
      senderId: new Types.ObjectId(userId),
      requestId: dto.requestId,
    };
    let message = await this.messages.findOne(key).lean().exec();
    if (!message) {
      try {
        return messageView(await this.messages.create({ ...key, text: dto.text }), userId);
      } catch (error) {
        if (!duplicateKey(error)) throw error;
        message = await this.messages.findOne(key).lean().exec();
      }
    }
    if (!message || message.text !== dto.text) {
      throw new ConflictException('This message request has already been used.');
    }
    return messageView(message, userId);
  }

  private async findAccessibleConversation(conversationId: string, userId: string) {
    const conversation = await this.conversations.findOne({
      _id: new Types.ObjectId(conversationId),
      ...participantFilter(new Types.ObjectId(userId)),
    }).lean().exec();
    if (!conversation) throw this.unavailable();
    const requirement = await this.findPublishedRequirement(conversation.requirementId);
    if (!requirement?.buyerId?.equals(conversation.buyerId)) throw this.unavailable();
    await this.assertActiveParticipants(conversation.buyerId, conversation.initiatorId);
    return conversation;
  }

  private findPublishedRequirement(requirementId: Types.ObjectId) {
    return this.requirements.findOne({
      _id: requirementId,
      status: ClientRequirementStatus.PUBLISHED,
    }).select('_id buyerId').lean().exec();
  }

  private async assertActiveParticipants(buyerId: Types.ObjectId, initiatorId: Types.ObjectId) {
    const users = await this.users.find({
      _id: { $in: [buyerId, initiatorId] },
      accountStatus: activeStatus,
    }).select('_id role').lean().exec();
    if (!users.some(user => buyerId.equals(user._id) && user.role === UserRole.BUYER) ||
        !users.some(user => initiatorId.equals(user._id))) throw this.unavailable();
  }

  private unavailable() {
    return new NotFoundException('Conversation not available.');
  }
}
