"use client";
import { useState } from 'react';
import { Modal, Popconfirm, Select } from 'antd';
import { CheckOutlined, CreditCardOutlined, DeleteOutlined, DownOutlined, MailOutlined, PhoneOutlined, SearchOutlined, ShopOutlined, UndoOutlined, WalletOutlined } from '@ant-design/icons';
import { PREORDER_STORES, storeLabel } from '@/lib/preorders';
import { changedAfterHandover, ORDER_STEPS, orderStep, shownOrders } from '@/lib/preorderSteps';
import s from './PreorderOrders.module.css';

const when = (d) => new Date(d).toLocaleString('hu-HU', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
const PAGE = 50;

// Egy előrendelő: név, darab, hol tart, és egyetlen gomb, a következő teendő; a többi adat és művelet lenyitva
function Order({ o, product, open, onToggle, canMessage, actions }) {
  const step = orderStep(o);
  const changed = changedAfterHandover(o);
  return (
    <li className={s.order} data-allapot={step} data-elorendelo={o.id}>
      <div className={s.line}>
        <button type="button" className={s.who} aria-expanded={open} onClick={onToggle}>
          <b>{o.name}</b>
          <span>
            <span className={s.inlineQty}>{o.quantity} db</span>
            {product && <em>{product}</em>}
            <span>{ORDER_STEPS[step].one}</span>
            {o.pickupStore && <span data-atvetel-sor={o.pickupStore}>{storeLabel(o.pickupStore)}</span>}
            {o.checkoutAt && !o.paidAt && <span className={s.note} data-stripe-kattintott title={`A „Megveszem most” gombra kattintott: ${when(o.checkoutAt)}. Hogy fizetett-e, a Stripe-ban látszik.`}><CreditCardOutlined /> Stripe-ra ment</span>}
            {changed && <span className={s.note}>Átadás után módosította</span>}
          </span>
        </button>
        <strong className={s.qty} aria-hidden="true">{o.quantity} db</strong>
        {step === 'pay' && <button type="button" className={`${s.next} ${s.pay}`} onClick={() => actions.paid(o, true)}><WalletOutlined /> Fizetve</button>}
        {step === 'hand' && <button type="button" className={`${s.next} ${s.hand}`} onClick={() => actions.handed(o, true)}><CheckOutlined /> Átadás</button>}
        {step === 'done' && <span className={s.doneMark}><CheckOutlined /> Átadva</span>}
        <button type="button" className={s.more} aria-expanded={open} aria-label={`${o.name}: részletek`} onClick={onToggle}><DownOutlined /></button>
      </div>
      {open && (
        <div className={s.details} data-reszletek>
          <dl>
            <div><dt>Leadva</dt><dd>{when(o.date)}</dd></div>
            {o.updatedAt && o.updatedAt !== o.date && <div><dt>Módosítva</dt><dd>{when(o.updatedAt)}</dd></div>}
            {o.paidAt && <div><dt>Fizetve</dt><dd>{when(o.paidAt)}{o.paidBy ? `, ${o.paidBy}` : ''}</dd></div>}
            {o.handedOverAt && <div><dt>Átadva</dt><dd>{when(o.handedOverAt)}{o.handedOverBy ? `, ${o.handedOverBy}` : ''}</dd></div>}
            {!o.pickupStore && <div><dt>Átvétel</dt><dd>nincs megadva</dd></div>}
          </dl>
          <div className={s.tools}>
            {o.phone && <a href={`tel:${o.phone.replace(/[^\d+]/g, '')}`}><PhoneOutlined /> {o.phone}</a>}
            {o.email && <a href={`mailto:${o.email}`}><MailOutlined /> {o.email}</a>}
            {canMessage && (o.email || o.hasEmail) && <button type="button" data-uzenet onClick={() => actions.message(o)}><MailOutlined /> Üzenet</button>}
            {step === 'pay' && <Popconfirm title="Még nincs fizetve." description="Átadod így is?" onConfirm={() => actions.handed(o, true)} okText="Átadás" cancelText="Mégse"><button type="button"><CheckOutlined /> Átadás fizetés nélkül</button></Popconfirm>}
            {o.handedOverAt && !o.paidAt && <button type="button" onClick={() => actions.paid(o, true)}><WalletOutlined /> Fizetve</button>}
            {o.paidAt && <Popconfirm title="Visszavonod a fizetést?" onConfirm={() => actions.paid(o, false)} okText="Igen" cancelText="Mégse"><button type="button"><UndoOutlined /> Fizetés visszavonása</button></Popconfirm>}
            {o.handedOverAt && <Popconfirm title="Visszavonod az átadást?" onConfirm={() => actions.handed(o, false)} okText="Igen" cancelText="Mégse"><button type="button"><UndoOutlined /> Átadás visszavonása</button></Popconfirm>}
            <Popconfirm title="Törlöd ezt a jelentkezést?" onConfirm={() => actions.remove(o)} okText="Igen" cancelText="Mégse" okButtonProps={{ danger: true }}><button type="button" className={s.danger} aria-label="Jelentkezés törlése"><DeleteOutlined /> Törlés</button></Popconfirm>
          </div>
        </div>
      )}
    </li>
  );
}

// Egy termék vagy egy játék összes előrendelője. orders: a sorok; productName(o): a termék neve (játéknál), különben null;
// actions: { paid, handed, remove, message }. A szülő akkor rendereli, ha nyitva van, így mindig az összes sorral indul.
export default function PreorderOrders({ title, orders, productName = null, canMessage, actions, onClose }) {
  const [step, setStep] = useState('all');
  const [query, setQuery] = useState('');
  const [store, setStore] = useState(null);
  const [openId, setOpenId] = useState(null);
  const [limit, setLimit] = useState(PAGE);
  const stores = PREORDER_STORES.filter(id => orders.some(o => o.pickupStore === id));
  const inStore = orders.filter(o => !store || o.pickupStore === store);
  const rows = shownOrders(inStore, { step, query, productName });
  const pieces = (list) => list.reduce((n, o) => n + (o.quantity || 0), 0);
  return (
    <Modal open onCancel={onClose} footer={null} width={860} title={title} data-elorendelok>
      <div className={s.window} data-elorendelok-ablak>
        <div className={s.steps} role="group" aria-label="Szűrés állapot szerint">
          {['all', ...Object.keys(ORDER_STEPS)].map(key => {
            const list = key === 'all' ? inStore : inStore.filter(o => orderStep(o) === key);
            return (
              <button key={key} type="button" aria-pressed={step === key} onClick={() => { setStep(key); setLimit(PAGE); }} data-szuro={key}>
                <b>{list.length}</b><span>{key === 'all' ? 'Mindenki' : ORDER_STEPS[key].many}</span><small>{pieces(list)} db</small>
              </button>
            );
          })}
        </div>
        {orders.length > 5 && (
          <div className={s.find}>
            <label><SearchOutlined aria-hidden="true" /><input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={productName ? 'Név, termék, telefon…' : 'Név, telefon, e-mail…'} aria-label="Keresés az előrendelők között" /></label>
            {stores.length > 1 && <Select size="large" allowClear value={store} onChange={(v) => setStore(v ?? null)} placeholder="Minden bolt" aria-label="Szűrés átvételi bolt szerint" suffixIcon={<ShopOutlined />} options={stores.map(id => ({ value: id, label: storeLabel(id) }))} />}
          </div>
        )}
        {rows.length ? (
          <ul className={s.list}>
            {rows.slice(0, limit).map(o => <Order key={o.id} o={o} product={productName?.(o)} open={openId === o.id} onToggle={() => setOpenId(id => (id === o.id ? null : o.id))} canMessage={canMessage} actions={actions} />)}
          </ul>
        ) : <p className={s.empty}>{orders.length ? 'Nincs ilyen előrendelő.' : 'Még nincs jelentkező.'}</p>}
        {rows.length > limit && <button type="button" className={s.showMore} onClick={() => setLimit(n => n + PAGE)}>Több ({rows.length - limit})</button>}
      </div>
    </Modal>
  );
}
