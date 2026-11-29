import { marketplaceLabel } from '@/lib/marketplace-label';
import { useEffect, useState } from 'react';
import { Image } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { get, multipart } from '@/features/agent/api';
import { useAgentAction, useAgentRead } from '@/features/agent/hooks';
import { agentRequest, isCurrentAgentSession, type AgentSession } from '@/features/agent/session';
import { getApiErrorMessage } from '@/lib/api-client';
import { verificationEvidence, verificationLabels, type VerificationKind, type VerificationState } from '@/features/agent/verification';
import type { LocalImage } from '@/features/agent/types';
import type { AgentScreenProps } from './AgentWorkspace';
import { pickImages } from './Media';
import { Card, Feedback, Result, TextLine } from './shared';

export function VerificationStatusRow({ session, active, kind, agencyName }:
  Pick<AgentScreenProps, 'session' | 'active'> & { kind: VerificationKind; agencyName?: string }) {
  const verification = useAgentRead(session, ['verification', kind], signal => get<VerificationState>('/verification/' + kind, signal), active);
  const publicAgency = useAgentRead(session, ['public-agency-verification', agencyName], signal =>
    get<{ isVerified?: boolean }>('/agencies/public', signal, { name: agencyName }),
    active && kind === 'agency' && Boolean(agencyName) && verification.data?.eligible === false);
  return <Result query={verification}>{status => status.eligible
    ? <TextLine>Profile verification: {verificationLabels[status.status]}</TextLine>
    : <TextLine>{publicAgency.data && (publicAgency.data.isVerified ? 'Agency profile verified. ' : 'Agency profile unverified. ')}Only the designated applicant can view the agency review.</TextLine>
  }</Result>;
}

function PrivateEvidence({ session, kind, revision }: { session: AgentSession; kind: VerificationKind; revision: number }) {
  const [uri, setUri] = useState<string>();
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    void agentRequest(session, signal => verificationEvidence(kind, revision, signal), controller.signal)
      .then(image => { if (!controller.signal.aborted) setUri(image); })
      .catch(error => { if (!controller.signal.aborted) setError(getApiErrorMessage(error)); });
    return () => controller.abort();
  }, [session, kind, revision, attempt]);
  if (error) return <><TextLine>{error}</TextLine><Button label="Retry evidence" variant="outline" onPress={() => {
    setUri(undefined); setError(''); setAttempt(value => value + 1);
  }} /></>;
  return uri ? <Image source={{ uri }} style={{ width: '100%', height: 240 }} resizeMode="contain"
    accessibilityLabel="Private verification evidence" onError={() => setError('Verification evidence could not be displayed.')} />
    : <TextLine>Loading private evidence...</TextLine>;
}

export function Verification({ session, active, kind }: AgentScreenProps & { kind: VerificationKind }) {
  const endpoint = '/verification/' + kind;
  const query = useAgentRead(session, ['verification', kind], signal => get<VerificationState>(endpoint, signal), active);
  const action = useAgentAction(session);
  const [draft, setDraft] = useState<string>();
  const [document, setDocument] = useState<LocalImage>();
  const [evidenceRevision, setEvidenceRevision] = useState<number>();

  async function chooseDocument() {
    try {
      const [selected] = await pickImages(1);
      if (!selected || !isCurrentAgentSession(session)) return;
      if (selected.size > 4 * 1024 * 1024) throw new Error('The image must be 4 MB or smaller.');
      setDocument(selected);
    } catch (error) {
      if (isCurrentAgentSession(session)) action.setError(error instanceof Error ? error.message : 'Select a supported document image.');
    }
  }

  return (
    <Card title={kind === 'agent' ? 'Agent verification' : 'Agency verification'}>
      <Feedback {...action} />
      <Result query={query}>{request => {
        if (!request.eligible) return <TextLine>An admin must designate you to submit for this agency.</TextLine>;
        const last = request.attempts.at(-1);
        const information = draft ?? last?.information ?? '';
        return <>
          <TextLine>{marketplaceLabel(request.name)} · {verificationLabels[request.status]}</TextLine>
          {last && <TextLine>Submitted {new Date(last.submittedAt).toLocaleString()}</TextLine>}
          {last?.reviewedAt && <TextLine>Reviewed {new Date(last.reviewedAt).toLocaleString()}</TextLine>}
          {last?.reason && <TextLine>Rejection reason · {last.reason}</TextLine>}
          {last && <>
            <Button label={evidenceRevision === last.revision ? 'Hide submitted evidence' : 'View submitted evidence'}
              variant="outline" disabled={!active || action.busy}
              onPress={() => setEvidenceRevision(value => value === last.revision ? undefined : last.revision)} />
            {active && evidenceRevision === last.revision &&
              <PrivateEvidence key={last.revision} session={session} kind={kind} revision={last.revision} />}
          </>}
          {(request.status === 'not_submitted' || request.status === 'rejected') && <>
            <TextLine>{kind === 'agency' ? 'Upload proof of business registration or an agency authorization letter.' : 'Upload a professional credential or agency affiliation letter.'} Redact unrelated personal details. JPEG, PNG or WebP, up to 4 MB.</TextLine>
            <Field label="Supporting information" value={information} maxLength={500} multilineRows={3} onChangeText={setDraft} />
            <Button label={document ? 'Replace supporting document' : 'Choose supporting document'} variant="outline" disabled={!active || action.busy} onPress={() => void chooseDocument()} />
            {document && <TextLine>Document selected</TextLine>}
            <Button label={action.busy ? 'Submitting…' : request.status === 'rejected' ? 'Resubmit verification' : 'Submit verification'}
              disabled={!active || action.busy || !document || !information.trim()}
              onPress={() => {
                if (!document) return;
                void action.run('verification', signal => multipart('post', endpoint, { information: information.trim() }, { document: [document] }, signal), () => {
                  setDocument(undefined);
                  setEvidenceRevision(undefined);
                  setDraft(undefined);
                });
              }} />
          </>}
        </>;
      }}</Result>
    </Card>
  );
}
