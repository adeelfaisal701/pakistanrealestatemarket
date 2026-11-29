import { Fragment, useRef, useState } from 'react';
import { isAxiosError } from 'axios';
import { Button } from '@/components/ui/Button';
import { get, write } from '@/features/agent/api';
import { useAgentAction, useAgentRead } from '@/features/agent/hooks';
import { createUuidV4 } from '@/features/analytics/identifiers';
import type { AgentScreenProps } from './AgentWorkspace';
import { Card, Choice, Feedback, Result, TextLine, confirm } from './shared';

interface Page<T> { items: T[]; hasMore: boolean }
interface CreditEntry {
  id: string; operation: string; amount: number; balanceBefore: number;
  balanceAfter: number; reason: string; occurredAt: string;
  advertisementId?: string; originalTransactionId?: string;
}
interface History extends Page<CreditEntry> { balance: number }
interface Package { key: string; name: string; description: string; cost: number | null; active: boolean; version: number; durationDays: number }
interface PromotionTerm {
  package: string; status: string; startsAt: string | null; expiresAt: string | null; remainingMs: number;
  targetPackages: { name: string; direction: string }[]; policyMessage: string;
}
interface Advertisement { id: string; title: string; package: string | null; promotion: PromotionTerm | null }

function PromotionDetails({ promotion, showPolicy = false }: { promotion: PromotionTerm; showPolicy?: boolean }) {
  const minutes = Math.ceil(promotion.remainingMs / 60_000);
  return <>
    <TextLine>{promotion.package} ({promotion.status})</TextLine>
    {promotion.startsAt && <TextLine>Activated {new Date(promotion.startsAt).toLocaleString()}</TextLine>}
    {promotion.expiresAt && <TextLine>Promotion expiry {new Date(promotion.expiresAt).toLocaleString()}</TextLine>}
    {promotion.remainingMs > 0 && <TextLine>Remaining {Math.floor(minutes / 1440)}d {Math.floor(minutes % 1440 / 60)}h {minutes % 60}m</TextLine>}
    {showPolicy && promotion.targetPackages.length > 0 && <TextLine>Available packages {promotion.targetPackages.map(item => item.name + ' (' + item.direction + ')').join(', ')}</TextLine>}
    {showPolicy && <><TextLine>{promotion.policyMessage}</TextLine>
      <TextLine>Credit adjustment and eligible return are pending policy approval.</TextLine></>}
  </>;
}

export function PromotionCredits({ session, active, kind, advertisementId, open }: AgentScreenProps & { kind: 'agent' | 'agency'; advertisementId?: string }) {
  const endpoint = '/promotion-credits/' + kind;
  const [page, setPage] = useState(1);
  const [adsPage, setAdsPage] = useState(1);
  const [selectedAd, setSelectedAd] = useState('');
  const [selectedPackage, setSelectedPackage] = useState('');
  const wallet = useAgentRead(session, ['promotion-credits', kind, page], signal => get<History>(endpoint, signal, { page }), active);
  const packages = useAgentRead(session, ['promotion-credit-packages'], signal => get<Package[]>('/promotion-credits/packages', signal), active);
  const advertisements = useAgentRead(session, ['promotion-credit-advertisements', kind, adsPage], signal =>
    get<Page<Advertisement>>(endpoint + '/advertisements', signal, { page: adsPage }), active && wallet.isSuccess);
  const detail = useAgentRead(session, ['promotion-credit-detail', kind, advertisementId], signal =>
    get<{ promotion: PromotionTerm | null }>(endpoint + '/advertisements/' + advertisementId + '/promotion', signal), active && wallet.isSuccess && Boolean(advertisementId));
  const action = useAgentAction(session);
  const pending = useRef<{ fingerprint: string; key: string } | undefined>(undefined);

  const options = (packages.data ?? []).filter(option => option.active && option.cost !== null);
  const availableAds = (advertisements.data?.items ?? []).filter(ad => !ad.package);
  const choice = options.find(option => option.key === selectedPackage);
  const eligible = availableAds.some(ad => ad.id === selectedAd);

  function activate() {
    if (!choice || !eligible) return;
    confirm('Activate promotion?', 'Spend ' + choice.cost + ' credits. The promotion ends by the listing expiry.', () => {
      const payload = { advertisementId: selectedAd, package: choice.key, packageVersion: choice.version };
      const fingerprint = JSON.stringify(payload);
      const key = pending.current?.fingerprint === fingerprint ? pending.current.key : createUuidV4();
      pending.current = { fingerprint, key };
      void action.run('promotion-credits', async signal => {
        try {
          return await write('post', endpoint + '/activate', { ...payload, key }, signal);
        } catch (error) {
          const details = isAxiosError(error) ? error.response?.data?.errors : undefined;
          if (Number.isSafeInteger(details?.availableCredits) && Number.isSafeInteger(details?.requiredCredits)) {
            void wallet.refetch();
            throw new Error('Insufficient credits. ' + details.requiredCredits + ' required and ' + details.availableCredits + ' available.');
          }
          throw error;
        }
      }, () => {
        pending.current = undefined;
        setSelectedAd('');
        setPage(1);
      });
    });
  }

  return <Card title={kind === 'agency' ? 'Agency promotion credits' : 'Agent promotion credits'}>
    <Feedback {...action} />
    {advertisementId && <Button label={kind === "agent" ? "View agency credits" : "View agent credits"} variant="outline" onPress={() => open(kind === "agent" ? "agency-promotion-credits" : "promotion-credits", advertisementId)} />}
    <Result query={wallet}>{history => <>
      <TextLine>{history.balance.toLocaleString()} available credits</TextLine>
      {advertisementId && <Result query={detail}>{data => data.promotion ? <PromotionDetails promotion={data.promotion} showPolicy /> : <TextLine>No promotion on this advertisement.</TextLine>}</Result>}
      <TextLine>Promotion terms are capped at the listing expiry.</TextLine>
      <Result query={packages}>{items => items.map(option => <TextLine key={option.key}>
        {option.name} · {option.active && option.cost !== null ? option.cost + ' credits' : 'Unavailable'} · {option.durationDays} days standard. {option.description}
      </TextLine>)}</Result>
      <Result query={advertisements}>{data => <>
        {data.items.map(item => <Card key={item.id} title={item.title}>{item.promotion ? <><PromotionDetails promotion={item.promotion} />{item.promotion.status !== 'active' && <TextLine>Normal Marketplace ranking</TextLine>}<Button label="Promotion details" variant="outline" onPress={() => open(kind === "agency" ? "agency-promotion-credits" : "promotion-credits", item.id)} /></> : <TextLine>Normal Marketplace ranking. Eligible for promotion.</TextLine>}</Card>)}
        {!data.items.length && <TextLine>No eligible advertisements on this page.</TextLine>}
        <Button label="Previous ads" variant="outline" disabled={adsPage === 1 || action.busy} onPress={() => setAdsPage(adsPage - 1)} />
        <Button label="Next ads" variant="outline" disabled={!data.hasMore || action.busy} onPress={() => setAdsPage(adsPage + 1)} />
      </>}</Result>
      {availableAds.length > 0 && <Choice label="Advertisement" value={selectedAd} onChange={setSelectedAd}
        values={['', ...availableAds.map(ad => ad.id)]} labels={{ '': 'Select advertisement', ...Object.fromEntries(availableAds.map(ad => [ad.id, ad.title])) }} />}
      {options.length > 0 && <Choice label="Package" value={selectedPackage} onChange={setSelectedPackage}
        values={['', ...options.map(option => option.key)]} labels={{ '': 'Select package', ...Object.fromEntries(options.map(option => [option.key, option.name + ' · ' + option.cost + ' credits'])) }} />}
      {choice?.cost != null && choice.cost > history.balance && <TextLine>Insufficient credits. {choice.cost} required and {history.balance} available.</TextLine>}
      <Button label={action.busy ? 'Activating…' : 'Activate promotion'} disabled={!active || action.busy || !eligible || choice?.cost == null || choice.cost > history.balance} onPress={activate} />
      <Button label="Refresh credits" variant="outline" disabled={!active || action.busy} onPress={() => {
        void wallet.refetch();
        void packages.refetch();
        if (wallet.isSuccess) {
          void advertisements.refetch();
          if (advertisementId) void detail.refetch();
        }
      }} />
      <Card title="Transaction history">
        {history.items.map(entry => <Fragment key={entry.id}>
          <TextLine>
            {entry.operation.replaceAll('_', ' ')} · {entry.amount > 0 ? '+' : ''}{entry.amount} credits · {entry.balanceBefore} → {entry.balanceAfter} · {entry.reason} · {new Date(entry.occurredAt).toLocaleString()}
          </TextLine>
          <TextLine>Reference {entry.id}</TextLine>
          {entry.advertisementId && <TextLine>Advertisement {entry.advertisementId}</TextLine>}
          {entry.originalTransactionId && <TextLine>Original transaction {entry.originalTransactionId}</TextLine>}
        </Fragment>)}
        {!history.items.length && <TextLine>No credit transactions yet.</TextLine>}
        <Button label="Previous transactions" variant="outline" disabled={page === 1 || action.busy} onPress={() => setPage(page - 1)} />
        <Button label="Next transactions" variant="outline" disabled={!history.hasMore || action.busy} onPress={() => setPage(page + 1)} />
      </Card>
    </>}</Result>
  </Card>;
}
