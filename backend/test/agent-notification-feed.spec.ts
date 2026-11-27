import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';
import { NotificationsService } from '../src/modules/notifications/notifications.service';

test('the agent CRM notification feed and mark-read action use the authenticated account scope', async () => {
  const accountId = new Types.ObjectId();
  const ownNotification = new Types.ObjectId();
  const otherNotification = new Types.ObjectId();
  const readAt = new Date();
  const chain = (value: unknown) => {
    const result = { sort: () => result, limit: () => result, lean: () => result, exec: async () => value };
    return result;
  };
  const model = {
    find: (filter: unknown) => {
      assert.deepEqual(filter, { userId: accountId });
      return chain([{ _id: ownNotification, title: 'Listing reviewed', message: 'Your listing was reviewed.' }]);
    },
    countDocuments: (filter: { userId: Types.ObjectId }) => {
      assert.deepEqual(filter.userId, accountId);
      return chain(1);
    },
    findOneAndUpdate: (filter: { _id: string; userId: Types.ObjectId }) => {
      assert.deepEqual(filter.userId, accountId);
      return chain(filter._id === String(ownNotification) ? { _id: ownNotification, readAt } : null);
    },
  };
  const service = new NotificationsService(model as never, {} as never);
  const feed = await service.list(String(accountId));
  assert.deepEqual(feed.items.map((item) => item.id), [String(ownNotification)]);
  assert.equal(feed.unreadCount, 1);
  assert.deepEqual(await service.markRead(String(accountId), String(ownNotification)), { id: String(ownNotification), readAt });
  await assert.rejects(service.markRead(String(accountId), String(otherNotification)), NotFoundException);
});
