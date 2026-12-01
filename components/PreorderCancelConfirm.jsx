"use client";
import { useState } from 'react';

// Az előrendelés lemondásának megerősítése (app/(naptar)/elorendeles/lemondas): a gomb küldi el (POST)
export default function PreorderCancelConfirm({ token, productName, quantity, store }) {
  const [state, setState] = useState('idle'); // idle | loading | done | error
  const [error, setError] = useState('');

  const confirm = async () => {
    setState('loading');
    try {
      const res = await fetch('/api/preorders/cancel', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token }) });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data || data.error) {
        setError((data && data.error) || 'A lemondás most nem sikerült. Próbáld újra.');
        setState('error');
        return;
      }
      setState('done');
    } catch {
      setError('Hálózati hiba történt. Próbáld újra.');
      setState('error');
    }
  };

  if (state === 'done') {
    return <p className="text-[#E0D6C8] text-lg" role="status" data-lemondva>Lemondtad az előrendelést: <b className="text-[#E5B15D]">{productName}</b>. Köszönjük, hogy szóltál!</p>;
  }
  return (
    <>
      <p className="text-[#E0D6C8] text-lg mb-2">Biztosan lemondod ezt az előrendelést?</p>
      <p className="text-[#E5B15D] text-xl font-bold mb-1">{productName}</p>
      <p className="text-[#baaaac] mb-6">{quantity} db{store ? ` · átvétel: ${store}` : ''}</p>
      {state === 'error' && <p className="text-red-400 mb-4" role="alert">{error}</p>}
      <button
        type="button"
        onClick={confirm}
        disabled={state === 'loading'}
        className="w-full min-h-[48px] rounded-full bg-[#E5B15D] text-[#160f0b] font-bold text-base disabled:opacity-60 cursor-pointer"
        data-lemondas-gomb
      >
        {state === 'loading' ? 'Lemondás…' : 'Igen, lemondom'}
      </button>
      <p className="text-[#9a8a8c] text-sm mt-4">Ha meggondolod magad, később újra előrendelheted, amíg nyitott.</p>
    </>
  );
}
