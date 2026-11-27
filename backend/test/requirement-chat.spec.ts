import 'reflect-metadata';
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { Types } from 'mongoose';
import { IS_PUBLIC_KEY } from '../src/common/decorators/public.decorator';
import { JwtAuthGuard } from '../src/common/guards/jwt-auth.guard';
import { SendRequirementMessageDto } from '../src/modules/requirements/dto/send-requirement-message.dto';
import { RequirementChatController } from '../src/modules/requirements/requirement-chat.controller';
import { RequirementChatService } from '../src/modules/requirements/requirement-chat.service';

const buyerId = new Types.ObjectId();
const memberId = new Types.ObjectId();
const strangerId = new Types.ObjectId();
const requirementId = new Types.ObjectId();
const asString = String;
const body = { text: 'Is this still available?', requestId: '7cfc8ee7-1fb8-47ab-9917-c936f26cb439' };

type Row = Record<string, any>;
function matches(row: Row, filter: Row): boolean {
  return Object.entries(filter).every(([name, value]) => {
    if (name === '$or') return value.some((branch: Row) => matches(row, branch));
    if (value && '$in' in Object(value)) return value.$in.some((item: unknown) => String(item) === String(row[name]));
    if (value && '$lt' in Object(value)) return String(row[name]) < String(value.$lt);
    return String(row[name]) === String(value);
  });
}

function model(rows: Row[], unique: string[] = []) {
  const query = (value: Row | Row[] | undefined) => {
    let result = value;
    const chain = {
      lean: () => chain,
      select: () => chain,
      sort: () => {
        if (Array.isArray(result)) result.sort((a, b) => String(b._id).localeCompare(String(a._id)));
        return chain;
      },
      limit: (size: number) => { if (Array.isArray(result)) result = result.slice(0, size); return chain; },
      exec: async () => result,
    };
    return chain;
  };
  return {
    findOne: (filter: Row) => query(rows.find(row => matches(row, filter))),
    find: (filter: Row) => query(rows.filter(row => matches(row, filter))),
    create: async (data: Row) => {
      if (unique.length && rows.some(row => unique.every(key => String(row[key]) === String(data[key])))) {
        throw Object.assign(new Error('Duplicate key'), { code: 11000 });
      }
      const row = { ...data, _id: new Types.ObjectId(), createdAt: new Date() };
      rows.push(row);
      return row;
    },
  };
}

function setup() {
  const conversations: Row[] = [];
  const messages: Row[] = [];
  const requirements = [{ _id: requirementId, buyerId, status: 'published', propertyType: 'House', purpose: 'rent' }];
  const users = [
    { _id: buyerId, role: 'buyer', accountStatus: 'active' },
    { _id: memberId, role: 'agent', accountStatus: 'active' },
    { _id: strangerId, role: 'admin', accountStatus: 'active' },
  ];
  const chat = new RequirementChatService(
    model(conversations, ['requirementId', 'initiatorId']) as never,
    model(messages, ['conversationId', 'senderId', 'requestId']) as never,
    model(requirements) as never,
    model(users) as never,
  );
  return { chat, conversations, messages, requirements, users };
}

test('all chat routes require JWT and validate trimmed messages and retry keys', async () => {
  assert.deepEqual(Reflect.getMetadata(GUARDS_METADATA, RequirementChatController), [JwtAuthGuard]);
  for (const name of ['open', 'inbox', 'read', 'send'] as const) {
    assert.equal(Reflect.getMetadata(IS_PUBLIC_KEY, RequirementChatController.prototype[name]), undefined);
  }
  assert.equal((await validate(plainToInstance(SendRequirementMessageDto, { ...body, text: '   ' }))).length, 1);
  assert.equal((await validate(plainToInstance(SendRequirementMessageDto, { ...body, text: 'x'.repeat(2001) }))).length, 1);
  assert.equal((await validate(plainToInstance(SendRequirementMessageDto, { ...body, requestId: 'bad' }))).length, 1);
  assert.equal((await validate(plainToInstance(SendRequirementMessageDto, body))).length, 0);
});

test('concurrent starts share one conversation and the owner cannot message themselves', async () => {
  const { chat, conversations } = setup();
  const [first, second] = await Promise.all([
    chat.open(asString(requirementId), asString(memberId)),
    chat.open(asString(requirementId), asString(memberId)),
  ]);
  assert.deepEqual(second, first);
  assert.equal(conversations.length, 1);
  assert.deepEqual(Object.keys(first).sort(), ['createdAt', 'id', 'isOwner', 'requirementId']);
  await assert.rejects(chat.open(asString(requirementId), asString(buyerId)), ConflictException);
});

test('only the participants can see or reply to a thread, including when the outsider is an admin', async () => {
  const { chat, messages } = setup();
  const thread = await chat.open(asString(requirementId), asString(memberId));
  await assert.rejects(chat.read(thread.id, asString(strangerId)), NotFoundException);
  await assert.rejects(chat.send(thread.id, asString(strangerId), body), NotFoundException);
  assert.deepEqual((await chat.inbox(asString(strangerId))).items, []);
  const [first, retry] = await Promise.all([
    chat.send(thread.id, asString(memberId), body), chat.send(thread.id, asString(memberId), body),
  ]);
  assert.equal(first.id, retry.id);
  assert.equal(messages.length, 1);
  await assert.rejects(chat.send(thread.id, asString(memberId), { ...body, text: 'Changed' }), ConflictException);
  assert.equal((await chat.inbox(asString(buyerId))).items[0].isOwner, true);
  const timeline = await chat.read(thread.id, asString(buyerId));
  assert.equal(timeline.items[0].isMine, false);
  assert.equal(timeline.items[0].text, body.text);
  assert.equal('senderId' in timeline.items[0], false);
  assert.equal((await chat.send(thread.id, asString(buyerId), body)).isMine, true);
});

test('unpublished, removed, or unavailable requirements block reads, sends, and new conversations', async () => {
  const { chat, requirements, users } = setup();
  const thread = await chat.open(asString(requirementId), asString(memberId));
  async function assertUnavailable() {
    await assert.rejects(chat.open(asString(requirementId), asString(memberId)), NotFoundException);
    await assert.rejects(chat.read(thread.id, asString(memberId)), NotFoundException);
    await assert.rejects(chat.send(thread.id, asString(buyerId), body), NotFoundException);
    assert.deepEqual((await chat.inbox(asString(memberId))).items, []);
  }
  for (const status of ['draft', 'paused', 'closed', 'suspended']) {
    requirements[0].status = status;
    await assertUnavailable();
  }
  requirements[0].status = 'published';
  users[0].accountStatus = 'suspended';
  await assertUnavailable();
  users[0].accountStatus = 'active';
  requirements.splice(0);
  await assertUnavailable();
});
