import { verificationIdentity } from '../../modules/verification/verification-identity';
import type { VerificationKind, VerificationStatus } from '../../modules/verification/verification.schema';
import { BuyerNotificationType } from '../../modules/buyer/schemas/buyer-notification.schema';
import { AssignmentStatus, MaintenanceStatus as Care, MAINTENANCE_TRANSITIONS, QuotationStatus } from '../../modules/maintenance/maintenance.constants';
import { DemoMedia } from './demo-media';
import { demoId, demoUuid, DemoRow, hash, row } from './demo-records';
import { agencies, agencyProfile, agents, buyers, emailFor, phoneFor, technicians } from './demo-seed-data';
import { after, hoursBefore, notice } from './demo-listings';

export function verificationRows(media: Map<string, DemoMedia>, now: Date): DemoRow[] {
  const rows: DemoRow[] = [], notifications: DemoRow[] = [];
  const adminId = demoId('accounts', 'admin');
  function add(kind: VerificationKind, key: string, applicant: string, status: VerificationStatus, resubmitted = false) {
    const id = key + ':' + kind;
    const subjectId = demoId(kind === 'agent' ? 'accounts' : 'agencies', key);
    const applicantId = demoId('accounts', applicant);
    const profile = kind === 'agent'
      ? { name: agents.find(item => item.key === key)!.name }
      : agencyProfile(key);
    const { name, ...details } = profile;
    const submittedAt = hoursBefore(now, 74);
    const reviewedAt = hoursBefore(now, 50);
    const revisedAt = hoursBefore(now, 24);
    const reason = 'The synthetic affiliation letter omitted the office contact. Submit a complete version.';
    const decision = resubmitted ? 'rejected' : status === 'verified' || status === 'rejected' ? status : undefined;
    const base = { name, ...(kind === 'agency' ? { profile: details } : {}),
      filename: media.get('evidence')!.filename };
    const attempts = status === 'not_submitted' ? [] : [{
      ...base, revision: 1, information: 'Synthetic training attachment for a Lahore brokerage.', submittedAt,
      ...(decision ? { decision, reviewerId: adminId, reviewedAt, ...(decision === 'rejected' ? { reason } : {}) } : {}),
    }];
    if (resubmitted) attempts.push({
      ...base, filename: media.get('evidence-revised')!.filename, revision: 2,
      information: 'Updated synthetic letter with the demo office contact.', submittedAt: revisedAt,
    });
    rows.push(row('verifications', id, {
      kind, subjectId, applicantId, status, revision: attempts.length, attempts,
      ...(attempts.length ? { identityDigest: verificationIdentity(profile) } : {}),
      createdAt: submittedAt, updatedAt: resubmitted ? revisedAt : decision ? reviewedAt : submittedAt,
    }, { kind, subjectId }));
    const verificationId = String(demoId('verifications', id));
    const addNotice = (action: string, revision: number, title: string, at: Date, read: boolean) =>
      notifications.push(notice(id + ':' + action, applicant, 'verification.' + action, title,
        'Open Verification to review your synthetic ' + kind + ' submission.',
        '/agent/verification?kind=' + kind, 'verification', verificationId,
        ['verification', verificationId, revision, action].join(':'), at, read));
    if (attempts.length) addNotice('submitted', 1, 'Verification submitted', submittedAt, Boolean(decision));
    if (decision) addNotice(decision, 1, decision === 'verified' ? 'Verification approved' : 'Verification rejected', reviewedAt, resubmitted);
    if (resubmitted) addNotice('resubmitted', 2, 'Verification resubmitted', revisedAt, false);
  }
  for (const key of ['sana', 'hamza', 'zoya']) add('agent', key, key, 'verified');
  add('agent', 'bilal', 'bilal', 'pending');
  add('agent', 'iman', 'iman', 'rejected');
  // Rehan has never submitted. The API derives that state from no record.
  add('agency', 'canal', 'sana', 'verified');
  add('agency', 'courtyard', 'hamza', 'pending', true);
  add('agency', 'avenue', 'zoya', 'not_submitted');
  return [...rows, ...notifications];
}

export function creditRows(now: Date): DemoRow[] {
  const rows: DemoRow[] = [], transactions: DemoRow[] = [], notifications: DemoRow[] = [];
  const actorId = demoId('accounts', 'admin');
  function wallet(kind: 'agent' | 'agency', key: string, recipient: string, deltas: number[]) {
    const walletKey = kind + ':' + key;
    const accountId = demoId(kind === 'agent' ? 'accounts' : 'agencies', key);
    const recipientId = demoId('accounts', recipient);
    const createdAt = hoursBefore(now, 72);
    let balance = 0;
    deltas.forEach((delta, index) => {
      const operation = index === 0 ? 'assignment' : index === 1 ? 'adjustment' : 'revocation';
      const reason = 'Local demo ' + operation + ' for training credits';
      const txnKey = walletKey + ':' + operation;
      const before = balance;
      balance += delta;
      const occurredAt = hoursBefore(now, 60 - index * 10);
      const requestKey = demoUuid('credit:' + txnKey);
      const txnId = String(demoId('creditTransactions', txnKey));
      transactions.push(row('creditTransactions', txnKey, {
        kind, accountId, actorId, recipientId, operation, amount: delta, reason, key: requestKey,
        fingerprint: hash(JSON.stringify([kind, String(accountId), operation, operation === 'revocation' ? -delta : delta, reason])),
        balanceBefore: before, balanceAfter: balance, occurredAt,
      }, { actorId, key: requestKey }));
      notifications.push(notice(txnKey, recipient, 'promotion_credit.' + operation, 'Demo credits ' + operation,
        'Open Promotion Credits to view the training ledger.', '/agent/promotion-credits?kind=' + kind,
        'promotion_credit', txnId, 'promotion_credit:' + txnId, occurredAt, index === 0 && deltas.length > 1));
    });
    rows.push(row('wallets', walletKey, {
      kind, accountId, balance, ...(kind === 'agency' ? { managerId: recipientId, managerAssignedBy: actorId } : {}),
      createdAt, updatedAt: now,
    }, { kind, accountId }));
  }
  wallet('agent', 'sana', 'sana', [80, 10, -15]);
  wallet('agent', 'hamza', 'hamza', [12]);
  wallet('agent', 'zoya', 'zoya', []);
  for (const agency of agencies) wallet('agency', agency.key, agency.manager, agency.key === 'canal' ? [110, -10, -20] : []);
  return [...rows, ...transactions, ...notifications];
}

const carePaths = [
  Care.PENDING, Care.UNDER_REVIEW, Care.ASSIGNED, Care.AWAITING_TECHNICIAN_ACCEPTANCE,
  Care.ACCEPTED, Care.ON_THE_WAY, Care.IN_PROGRESS, Care.AWAITING_CUSTOMER_CONFIRMATION, Care.COMPLETED,
];
const careFixtures = [
  { key: 'sink', title: 'Kitchen sink leak', description: 'Water drips below the trap after the kitchen tap is closed.', category: 'plumbing', area: 'Johar Town', status: Care.PENDING, technician: 0, buyer: 0 },
  { key: 'breaker', title: 'Breaker trips in guest room', description: 'The guest-room circuit trips when the ceiling fan starts.', category: 'electrical', area: 'Model Town', status: Care.UNDER_REVIEW, technician: 1, buyer: 1 },
  { key: 'offer', title: 'Washroom tap replacement', description: 'A worn valve leaves the cold tap running after use.', category: 'plumbing', area: 'Johar Town', status: Care.AWAITING_TECHNICIAN_ACCEPTANCE, technician: 0, buyer: 0 },
  { key: 'cooling', title: 'Bedroom AC loses cooling', description: 'The split unit runs but stops cooling after about an hour.', category: 'ac_repair', area: 'DHA Phase 5', status: Care.ACCEPTED, technician: 1, buyer: 2 },
  { key: 'work', title: 'Utility drain clears slowly', description: 'Water pools around the utility sink when the washing machine drains.', category: 'plumbing', area: 'Johar Town', status: Care.IN_PROGRESS, technician: 0, buyer: 1 },
  { key: 'done', title: 'Patio light restored', description: 'The outdoor wall fixture flickered and the switch faceplate had come loose.', category: 'electrical', area: 'Model Town', status: Care.COMPLETED, technician: 1, buyer: 2 },
] as const;

export function careRows(now: Date): DemoRow[] {
  const adminId = demoId('accounts', 'admin');
  const createdAt = hoursBefore(now, 48);
  const profiles = technicians.map((person, index) => {
    const userId = demoId('accounts', person.key);
    return row('technicianProfiles', person.key, {
      userId, categories: index === 0 ? ['plumbing'] : ['electrical', 'ac_repair'],
      skills: index === 0 ? ['Leak diagnosis', 'Drain traps'] : ['Circuit testing', 'Split AC service'],
      serviceAreas: index === 0 ? ['johar town'] : ['model town', 'dha phase 5'],
      city: 'Lahore', createdBy: adminId, createdAt, updatedAt: createdAt,
    }, { userId });
  });
  const rows: DemoRow[] = [], notifications: DemoRow[] = [];
  careFixtures.forEach((fixture, index) => {
    const buyer = buyers[fixture.buyer];
    const technician = technicians[fixture.technician];
    const customerId = demoId('accounts', buyer.key);
    const technicianId = demoId('accounts', technician.key);
    const past = carePaths.slice(0, carePaths.indexOf(fixture.status) + 1);
    const completed = fixture.status === Care.COMPLETED;
    const hasAssignment = past.includes(Care.AWAITING_TECHNICIAN_ACCEPTANCE);
    const accepted = past.includes(Care.ACCEPTED);
    const id = String(demoId('maintenanceRequests', fixture.key));
    const eventAt = (step: number) => after(createdAt, step * 3600000);
    const lastAt = eventAt(past.length - 1);
    const reference = 'GS-MR-' + createdAt.toISOString().slice(2, 10).replace(/-/g, '') + '-DEMA' + (index + 2);
    const timeline = past.map((status, step) => {
      const previous = past[step - 1];
      if (previous && !MAINTENANCE_TRANSITIONS[previous].includes(status)) throw new Error('Invalid demo Property Care transition.');
      const customer = status === Care.PENDING || status === Care.COMPLETED;
      const tech = step >= 4 && !customer;
      return { event: step ? 'status_changed' : 'request_submitted', fromStatus: previous, toStatus: status,
        actorRole: customer ? 'customer' : tech ? 'technician' : 'admin',
        actorId: customer ? customerId : tech ? technicianId : adminId, at: eventAt(step),
        _id: demoId('maintenanceRequests', fixture.key + ':event:' + step) };
    });
    rows.push(row('maintenanceRequests', fixture.key, {
      reference, customerId, contact: { name: buyer.name, email: emailFor(buyer.key), phone: phoneFor(10 + fixture.buyer) },
      title: fixture.title, description: fixture.description, category: fixture.category, propertyType: 'house',
      address: { line: 'Synthetic service address ' + (index + 1), area: fixture.area, city: 'Lahore' },
      status: fixture.status, revision: past.length - 1, createdAt, updatedAt: lastAt, timeline,
      ...(hasAssignment ? {
        technicianId, scheduledVisitAt: eventAt(5),
        assignments: [{
          _id: demoId('maintenanceRequests', fixture.key + ':assignment'), technicianId, assignedBy: adminId,
          assignedAt: eventAt(3), scheduledVisitAt: eventAt(5),
          status: completed ? AssignmentStatus.COMPLETED : accepted ? AssignmentStatus.ACCEPTED : AssignmentStatus.OFFER_PENDING,
          ...(accepted ? { respondedAt: eventAt(4) } : {}),
        }],
        quotation: {
          inspectionCharge: 1000, laborCharge: 2200, materialCharge: 600, total: 3800, currency: 'PKR',
          status: QuotationStatus.APPROVED, version: 1, preparedBy: adminId, sentAt: eventAt(1), respondedAt: eventAt(2), updatedAt: eventAt(2),
        },
      } : {}),
      ...(completed ? {
        completedAt: lastAt, updatedAt: eventAt(9),
        completionReport: { submittedBy: technicianId, submittedAt: eventAt(7),
          summary: 'Replaced the corroded fitting and tested the switch under load.',
          checklist: [{ label: 'Tested the repaired light', done: true }] },
        feedback: { rating: 5, comment: 'The technician explained the repair and left the patio tidy.', technicianId, createdAt: eventAt(9) },
        timeline: [...timeline, { event: 'feedback_submitted', actorRole: 'customer', actorId: customerId,
          at: eventAt(9), _id: demoId('maintenanceRequests', fixture.key + ':feedback') }],
      } : {}),
    }, { reference }));
    if (fixture.status === Care.PENDING) {
      notifications.push(notice('care:pending', 'admin', 'maintenance.request_submitted', 'New Property Care request', fixture.title,
        '/admin/maintenance/requests/' + id, 'maintenance_request', id, 'maintenance.created:' + id, createdAt));
    } else if (fixture.status === Care.AWAITING_TECHNICIAN_ACCEPTANCE) {
      notifications.push(notice('care:offer', technician.key, 'maintenance.job_offer', 'New Property Care job offer', fixture.title,
        '/technician/jobs/' + id, 'maintenance_request', id, 'maintenance.job_offer:' + id + ':' + (past.length - 1), lastAt));
    } else if (completed) {
      notifications.push(notice('care:completed', buyer.key, 'maintenance.status_changed', 'Property Care job completed', fixture.title,
        '/care/requests/' + id, 'maintenance_request', id, 'maintenance.status:' + id + ':' + (past.length - 1), lastAt, true));
    }
  });
  return [...profiles, ...rows, ...notifications];
}

export function buyerNoticeRows(now: Date) {
  const buyerId = demoId('accounts', 'maria');
  return ['garden-court', 'compact-flat'].map((key, index) => {
    const propertyId = demoId('properties', key);
    const dedupeKey = 'demo:property:' + String(propertyId);
    return row('buyerNotifications', key, {
      buyerId, propertyId, type: BuyerNotificationType.PROPERTY_PUBLISHED, title: 'New demo property in Lahore',
      message: 'Browse details and contact the listing agent in Marketplace.',
      dedupeKey, occurredAt: now, createdAt: now, updatedAt: now, readAt: index === 1 ? now : null, pushPending: false,
    }, { buyerId, dedupeKey });
  });
}
