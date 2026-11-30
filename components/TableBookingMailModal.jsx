"use client";
import { useState } from 'react';
import { Modal, Input, Button, Alert } from 'antd';
import { CloseOutlined, SendOutlined, UndoOutlined } from '@ant-design/icons';
import { arrivalMail, ARRIVAL_SUBJECT_MAX, ARRIVAL_BODY_MAX } from '@/lib/arrivalMail';
import { defaultDecisionMail } from '@/lib/tableBookingMail';

// Asztalfoglalás: a döntésről (elfogadás, elutasítás, lemondás) szóló levél, előre megírva, szerkeszthetően, élő
// előnézettel (pontosan az, ami kimegy: ugyanaz a lib/arrivalMail.js készíti). A „… és küldés” gomb dönt és elküldi.
// E-mail beállítás nélkül csak dönt (a foglalót telefonon kell értesíteni). A szülő akkor rendereli, ha nyitva van.
const label = { color: '#baaaac', fontSize: 13, fontWeight: 700, display: 'block', marginBottom: 6 };
const ACTIONS = { accept: ['Elfogadás', 'Elfogadás és küldés'], reject: ['Elutasítás', 'Elutasítás és küldés'], cancel: ['Lemondás', 'Lemondás és küldés'] };

export default function TableBookingMailModal({ booking, decision, seats, signer, canSend, busy, onClose, onConfirm }) {
  const draft = () => defaultDecisionMail(decision, booking, { seats, signer, base: window.location.origin });
  const [subject, setSubject] = useState(() => draft().subject);
  const [body, setBody] = useState(() => draft().body);
  const preview = arrivalMail({ subject, body }, {});
  const empty = !subject.trim() || !body.trim();
  const danger = decision !== 'accept';

  return (
    <Modal open width={760} onCancel={onClose} destroyOnHidden closeIcon={<CloseOutlined style={{ color: '#E5B15D' }} />}
      title={<span style={{ fontWeight: 800, color: '#f3ece3' }}>{ACTIONS[decision][0]}: levél {booking.name} részére</span>}
      footer={[
        <Button key="m" onClick={onClose} disabled={busy}>Mégse</Button>,
        <Button key="k" type="primary" danger={danger} icon={canSend ? <SendOutlined /> : null} loading={busy} disabled={canSend && empty}
          onClick={() => onConfirm(canSend ? { subject, body } : null)} style={danger ? undefined : { color: '#000', fontWeight: 'bold' }} data-foglalas-kuld>
          {canSend ? ACTIONS[decision][1] : `${ACTIONS[decision][0]} (levél nélkül)`}
        </Button>,
      ]}>
      <div className="flex flex-col gap-4 mt-3" data-foglalas-level>
        {!canSend && <Alert type="warning" showIcon title="Az e-mail küldés nincs beállítva: a foglalót telefonon értesítsd." />}
        <div className="grid gap-4 md:grid-cols-2">
          <div className="flex flex-col gap-3">
            <div><label htmlFor="foglalas-targy" style={label}>Tárgy</label><Input id="foglalas-targy" value={subject} onChange={e => setSubject(e.target.value)} maxLength={ARRIVAL_SUBJECT_MAX} disabled={!canSend} /></div>
            <div>
              <label htmlFor="foglalas-szoveg" style={label}>Szöveg</label>
              <Input.TextArea id="foglalas-szoveg" value={body} onChange={e => setBody(e.target.value)} maxLength={ARRIVAL_BODY_MAX} autoSize={{ minRows: 9, maxRows: 20 }} disabled={!canSend} data-foglalas-szoveg />
              <div style={{ color: '#9a8a8c', fontSize: 12, marginTop: 6 }}>A feladó: „{signer} – Tavern”. Ha a foglaló válaszol, a levele a Beérkezett levelek közé érkezik.</div>
            </div>
            <Button size="small" type="text" icon={<UndoOutlined />} onClick={() => { const d = draft(); setSubject(d.subject); setBody(d.body); }} disabled={!canSend} style={{ color: '#9a8a8c', alignSelf: 'flex-start' }}>Alapszöveg visszaállítása</Button>
          </div>
          <div>
            <span style={label}>Előnézet: így kapja meg</span>
            <div style={{ borderRadius: 12, overflow: 'hidden', border: '1px solid #2a2022' }}>
              <div style={{ padding: '8px 12px', background: '#211a1b', color: '#E0D6C8', fontSize: 13 }}><span style={{ color: '#9a8a8c' }}>Tárgy: </span><b>{preview.subject}</b></div>
              {/* a HTML-t a lib/arrivalMail.js készíti: minden beírt szöveg escape-elve */}
              <div dangerouslySetInnerHTML={{ __html: preview.html }} />
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
}
