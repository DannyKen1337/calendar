"use client";
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ConfigProvider, Button, Modal, Form, Input, InputNumber, Select, Segmented, Table, Tag, Popconfirm, Typography, message, Empty } from 'antd';
import { PlusOutlined, MailOutlined, DownOutlined, RightOutlined, SearchOutlined, LinkOutlined, FileExcelOutlined, EditOutlined, DeleteOutlined, LockOutlined, UnlockOutlined, TeamOutlined, EyeOutlined, CloseOutlined, CheckOutlined, UndoOutlined, WalletOutlined, CreditCardOutlined, NotificationOutlined, ShopOutlined, UpOutlined } from '@ant-design/icons';
import { adminTheme } from '@/components/AdminPage';
import MessageModal from '@/components/MessageModal';
import ArrivalNoticeModal from '@/components/ArrivalNoticeModal';
import { getGameColor } from '@/lib/gameConfig';
import useLiveRefresh from '@/lib/useLiveRefresh';
import { preorderLink, preorderGameLink, formatPrice, PRODUCT_NAME_MAX, PRODUCT_DESC_MAX, PRODUCT_RELEASE_MAX, PRODUCT_STOCK_MAX, PRODUCT_LIMIT_MAX, PRODUCT_PRICE_MAX, STRIPE_URL_MAX, normalizeStripeUrl, PREORDER_STORES, storeLabel, preorderStoreLink } from '@/lib/preorders';

const { Title, Text } = Typography;

const panel = 'bg-[#191314] p-4 rounded-xl border border-[#2a2022]';
const sideBtn = { color: '#E0D6C8', borderColor: '#2a2022', background: '#2a2022' };
const formatHu = (d) => (d ? new Date(d).toLocaleString('hu-HU', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '');
// Az átadott jelentkezések a lista aljára kerülnek (a többi sorrendje marad: leadás szerint); az Excelben név szerinti a sorrend
const handedLast = (orders) => [...orders].sort((a, b) => (a.handedOverAt ? 1 : 0) - (b.handedOverAt ? 1 : 0));
// A vásárló az átadás után módosította a jelentkezését (pl. más darabszám)
const changedAfterHandover = (o) => o.handedOverAt && o.updatedAt && new Date(o.updatedAt) > new Date(o.handedOverAt);
const STATUS_OPTIONS = [{ value: 'all', label: 'Mind' }, { value: 'open', label: 'Nyitott' }, { value: 'closed', label: 'Lezárt' }];

// Előrendelések kezelése: termékek játékonként, a beérkezett jelentkezések és Excel export
export default function PreorderAdmin() {
  const [messageApi, contextHolder] = message.useMessage();
  const [data, setData] = useState(null);
  const [messageTo, setMessageTo] = useState(null); // üzenet egy előrendelőnek (MessageModal)
  const [error, setError] = useState('');
  const [status, setStatus] = useState('all');
  const [gameFilter, setGameFilter] = useState([]);
  const [expanded, setExpanded] = useState({}); // productId => jelentkezők látszanak
  // productId => a termék kártyája ki van-e nyitva; alapból a nyitott előrendelések nyitva, a lezártak összecsukva (a felhasználó kérése)
  const [cardOpen, setCardOpen] = useState({});
  // játék => a játék termékei látszanak-e; alapból összecsukva, ha a játékban csak lezárt előrendelés van (a felhasználó kérése)
  const [gameShown, setGameShown] = useState({});
  const [expandedGames, setExpandedGames] = useState({}); // játék => a játék összes jelentkezője látszik
  const [gameQuery, setGameQuery] = useState({}); // játék => keresés a játék jelentkezői között
  const [editing, setEditing] = useState(null); // null: zárva; {}: új termék; {id,...}: szerkesztés
  const [saving, setSaving] = useState(false);
  const [arrival, setArrival] = useState(null); // a „Megérkezett” értesítő termékének azonosítója
  const [form] = Form.useForm();

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/admin-preorders', { cache: 'no-store' });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json || json.error) { setError((json && json.error) || 'Az adatok nem tölthetők be.'); return; }
      setError('');
      setData(json);
    } catch {
      setError('Hálózati hiba történt.');
    }
  }, []);

  // Az első betöltés külső rendszerből (API) szinkronizál, ezért effektben fut
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, [load]);
  // Az új jelentkezések oldalfrissítés nélkül is megjelennek
  useLiveRefresh(load, 10000);

  const post = async (actionType, payload) => {
    try {
      const res = await fetch('/api/admin-preorders', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ actionType, payload }) });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json || json.error) { messageApi.error((json && json.error) || 'A művelet nem sikerült.'); return null; }
      return json;
    } catch {
      messageApi.error('Hálózati hiba történt.');
      return null;
    }
  };

  const ordersByProduct = useMemo(() => {
    const map = new Map();
    (data?.preorders || []).forEach(o => { if (!map.has(o.productId)) map.set(o.productId, []); map.get(o.productId).push(o); });
    map.forEach((list, key) => map.set(key, handedLast(list)));
    return map;
  }, [data]);

  const copy = async (text, okText = 'Link vágólapra másolva!') => {
    try { await navigator.clipboard.writeText(text); messageApi.success(okText); }
    catch { messageApi.info({ content: text, duration: 10 }); }
  };

  const openEditor = (product) => {
    setEditing(product);
    form.setFieldsValue({ category: product.category, name: product.name || '', releaseDate: product.releaseDate || '', description: product.description || '', stock: product.stock ?? null, perPersonLimit: product.perPersonLimit ?? null, price: product.price ?? null, stripeUrl: product.stripeUrl || '', stores: product.stores || [] });
  };

  const save = async (values) => {
    setSaving(true);
    const ok = await post('SAVE_PRODUCT', { ...values, id: editing?.id });
    setSaving(false);
    if (!ok) return;
    messageApi.success(editing?.id ? 'Termék mentve.' : 'Termék felvéve, az előrendelés nyitott.');
    setEditing(null);
    form.resetFields();
    load();
  };

  const setOpen = async (p, isOpen) => {
    if (!(await post('SET_PRODUCT_OPEN', { id: p.id, isOpen }))) return;
    messageApi.success(isOpen ? 'Előrendelés megnyitva.' : 'Előrendelés lezárva. A jelentkezések megmaradnak.');
    setCardOpen(c => ({ ...c, [p.id]: true })); // az épp lezárt kártya nyitva marad; a következő betöltéskor már összecsukva jön
    load();
  };

  const removeProduct = async (p) => {
    if (!(await post('DELETE_PRODUCT', { id: p.id }))) return;
    messageApi.success('Termék törölve.');
    load();
  };

  const setHandedOver = async (o, handedOver) => {
    if (!(await post('SET_PREORDER_HANDED_OVER', { id: o.id, handedOver }))) return;
    messageApi.success(handedOver ? `Átadva: ${o.name}` : 'Átadás visszavonva.');
    load();
  };

  const setPaid = async (o, paid) => {
    if (!(await post('SET_PREORDER_PAID', { id: o.id, paid }))) return;
    messageApi.success(paid ? `Fizetve: ${o.name}` : 'Fizetés visszavonva.');
    load();
  };

  const removeOrder = async (o) => {
    if (!(await post('DELETE_PREORDER', { id: o.id }))) return;
    messageApi.success('Jelentkezés törölve.');
    load();
  };

  if (error && !data) return <div className={panel}><Text style={{ color: '#ff7875' }}>{error}</Text></div>;
  if (!data) return <div className={panel}><Text style={{ color: '#baaaac' }}>Betöltés...</Text></div>;

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const games = data.games.filter(g => gameFilter.length === 0 || gameFilter.includes(g));
  const matchesStatus = (p) => status === 'all' || (status === 'open' ? p.isOpen : !p.isOpen);
  const openCount = data.products.filter(p => p.isOpen).length;

  const fullData = !!data.messaging?.personalData;
  const productById = new Map(data.products.map(p => [p.id, p]));
  const orderColumns = [
    { title: 'Név', dataIndex: 'name', render: (t) => <span style={{ color: '#E0D6C8', fontWeight: 'bold' }}>{t}</span> },
    // Az e-mail és a telefon csak 2. szinten (személyes adatok joga); 1. szinten a szerver el sem küldi, helyette Üzenet gomb
    ...(fullData ? [
      { title: 'E-mail', dataIndex: 'email', render: (t) => <a href={`mailto:${t}`} style={{ color: '#baaaac' }}>{t}</a> },
      { title: 'Telefon', dataIndex: 'phone', render: (t) => <a href={`tel:${t.replace(/[^\d+]/g, '')}`} style={{ color: '#baaaac', whiteSpace: 'nowrap' }}>{t}</a> },
    ] : []),
    ...(data.messaging?.canMessage ? [{ title: '', key: 'msg', width: 110, render: (_, o) => (o.email || o.hasEmail) && (
      <Button size="small" icon={<MailOutlined />} data-uzenet onClick={() => setMessageTo({ kind: 'preorder', refId: o.id, name: o.name, context: `Előrendelés: ${productById.get(o.productId)?.name || ''}` })} style={sideBtn}>Üzenet</Button>
    ) }] : []),
    { title: 'Átvétel', dataIndex: 'pickupStore', width: 150, render: (id) => (id
      ? <Tag icon={<ShopOutlined />} style={{ margin: 0 }} data-atvetel-sor={id}>{storeLabel(id)}</Tag>
      : <span style={{ color: '#6f6466' }} title="Az átvételi hely választása előtt (2026. december 1.) leadott előrendelés">—</span>) },
    { title: 'Darab', dataIndex: 'quantity', align: 'right', width: 70 },
    { title: 'Leadva', dataIndex: 'date', render: (d, o) => <span style={{ color: '#9a8a8c', whiteSpace: 'nowrap' }} title={o.updatedAt && o.updatedAt !== d ? `Módosítva: ${formatHu(o.updatedAt)}` : undefined}>{formatHu(d)}</span> },
    { title: 'Fizetés', key: 'paid', width: 150, render: (_, o) => (o.paidAt ? (
      <div className="flex flex-col items-start gap-1">
        <span className="flex items-center gap-1">
          <Tag color="gold" icon={<WalletOutlined />} style={{ margin: 0 }} title={`${formatHu(o.paidAt)}${o.paidBy ? ` – ${o.paidBy}` : ''}`}>Fizetve</Tag>
          <Popconfirm title="Visszavonod a fizetést?" onConfirm={() => setPaid(o, false)} okText="Igen" cancelText="Mégse">
            <Button type="text" size="small" icon={<UndoOutlined />} aria-label="Fizetés visszavonása" title="Fizetés visszavonása" style={{ color: '#9a8a8c' }} />
          </Popconfirm>
        </span>
        <span style={{ color: '#9a8a8c', fontSize: 12, whiteSpace: 'nowrap' }}>{formatHu(o.paidAt)}</span>
        {o.paidBy && <span style={{ color: '#a8999b', fontSize: 12 }}>{o.paidBy}</span>}
      </div>
    ) : (
      <div className="flex flex-col items-start gap-1">
        <Button size="small" icon={<WalletOutlined />} onClick={() => setPaid(o, true)} style={{ ...sideBtn, color: '#E5B15D', borderColor: '#5c4520' }}>Fizetve</Button>
        {o.checkoutAt && <Tag color="purple" icon={<CreditCardOutlined />} style={{ margin: 0 }} title={`A „Megveszem most” gombra kattintott: ${formatHu(o.checkoutAt)}. Hogy fizetett-e, a Stripe-ban látszik.`} data-stripe-kattintott>Stripe-ra ment</Tag>}
      </div>
    )) },
    { title: 'Átadás', key: 'handover', width: 170, render: (_, o) => (o.handedOverAt ? (
      <div className="flex flex-col items-start gap-1">
        <span className="flex items-center gap-1">
          <Tag color="green" icon={<CheckOutlined />} style={{ margin: 0 }} title={`${formatHu(o.handedOverAt)}${o.handedOverBy ? ` – ${o.handedOverBy}` : ''}`}>Átadva</Tag>
          <Popconfirm title="Visszavonod az átadást?" onConfirm={() => setHandedOver(o, false)} okText="Igen" cancelText="Mégse">
            <Button type="text" size="small" icon={<UndoOutlined />} aria-label="Átadás visszavonása" title="Átadás visszavonása" style={{ color: '#9a8a8c' }} />
          </Popconfirm>
        </span>
        <span style={{ color: '#9a8a8c', fontSize: 12, whiteSpace: 'nowrap' }}>{formatHu(o.handedOverAt)}</span>
        {changedAfterHandover(o) && <Tag color="warning" style={{ margin: 0 }} title={`Módosítva: ${formatHu(o.updatedAt)}`}>Átadás után módosította</Tag>}
      </div>
    ) : (
      o.paidAt
        ? <Button size="small" icon={<CheckOutlined />} onClick={() => setHandedOver(o, true)} style={{ ...sideBtn, color: '#52c41a', borderColor: '#2f5d1f' }}>Átadás</Button>
        : (
          <Popconfirm title="Még nincs fizetve." description="Átadod így is?" onConfirm={() => setHandedOver(o, true)} okText="Átadás" cancelText="Mégse">
            <Button size="small" icon={<CheckOutlined />} style={{ ...sideBtn, color: '#52c41a', borderColor: '#2f5d1f' }}>Átadás</Button>
          </Popconfirm>
        )
    )) },
    { title: '', key: 'del', width: 60, render: (_, o) => (
      <Popconfirm title="Törlöd ezt a jelentkezést?" onConfirm={() => removeOrder(o)} okText="Igen" cancelText="Mégse">
        <Button type="text" danger icon={<DeleteOutlined />} aria-label="Jelentkezés törlése" />
      </Popconfirm>
    ) },
  ];

  const fadeHanded = (o) => (o.handedOverAt ? { style: { opacity: changedAfterHandover(o) ? 0.85 : 0.5 } } : {});

  const renderProduct = (p) => {
    const orders = ordersByProduct.get(p.id) || [];
    const total = orders.reduce((s, o) => s + (o.quantity || 0), 0);
    const isExpanded = !!expanded[p.id];
    const soldOut = p.stock !== null && total >= p.stock;
    const handedCount = orders.filter(o => o.handedOverAt).length;
    const paidOrders = orders.filter(o => o.paidAt);
    const paidQty = paidOrders.reduce((s, o) => s + (o.quantity || 0), 0);
    // darabszám átvételi hely szerint (ha valaki már választott boltot; a régi sorok „nincs megadva”)
    const byStore = orders.some(o => o.pickupStore)
      ? [...orders.reduce((m, o) => m.set(o.pickupStore || '', (m.get(o.pickupStore || '') || 0) + (o.quantity || 0)), new Map())].sort((a, b) => (a[0] ? PREORDER_STORES.indexOf(a[0]) : 99) - (b[0] ? PREORDER_STORES.indexOf(b[0]) : 99))
      : [];
    const shown = cardOpen[p.id] ?? p.isOpen;
    // összecsukott (alapból a lezárt) termék: csak egy sor a névvel és az összesítővel, kattintásra kinyílik
    if (!shown) return (
      <div key={p.id} className="rounded-xl border px-4 py-2.5 bg-[#2a2022] flex flex-wrap items-center gap-x-3 gap-y-1" style={{ borderColor: '#2a2022', borderLeft: `5px solid ${getGameColor({ category: p.category })}`, opacity: 0.85 }} data-termek-kartya={p.id} data-osszecsukva>
        <button
          type="button"
          onClick={() => setCardOpen(c => ({ ...c, [p.id]: true }))}
          aria-expanded={false}
          title="A termék részleteinek és gombjainak megjelenítése"
          className="bg-transparent border-none p-0 cursor-pointer text-left flex items-center gap-2 hover:underline min-h-[32px]"
          style={{ color: '#E0D6C8', fontSize: 16, fontWeight: 'bold', overflowWrap: 'anywhere', textUnderlineOffset: 4 }}
        >
          <RightOutlined style={{ fontSize: 11, color: '#9a8a8c' }} />
          {p.name}
        </button>
        <Tag color={p.isOpen ? 'green' : 'default'} style={{ margin: 0 }}>{p.isOpen ? 'Nyitott' : 'Lezárva'}</Tag>
        {p.stores?.length > 0 && p.stores.map(id => <Tag key={id} icon={<ShopOutlined />} style={{ margin: 0 }} data-termek-bolt={id}>{storeLabel(id)}</Tag>)}
        <span style={{ color: '#9a8a8c', fontSize: 13 }}>{orders.length} jelentkező · {total} db{orders.length > 0 ? ` · ${handedCount} / ${orders.length} átadva` : ''}</span>
      </div>
    );
    return (
      <div key={p.id} className="rounded-xl border p-4 bg-[#2a2022]" style={{ borderColor: '#2a2022', borderLeft: `5px solid ${getGameColor({ category: p.category })}`, opacity: p.isOpen ? 1 : 0.85 }} data-termek-kartya={p.id}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setExpanded(e => ({ ...e, [p.id]: !e[p.id] }))}
                title="Jelentkezők megjelenítése / elrejtése"
                className="bg-transparent border-none p-0 cursor-pointer text-left flex items-center gap-2 hover:underline"
                style={{ color: '#E0D6C8', fontSize: 17, fontWeight: 'bold', overflowWrap: 'anywhere', textUnderlineOffset: 4 }}
              >
                {isExpanded ? <DownOutlined style={{ fontSize: 11, color: '#E5B15D' }} /> : <RightOutlined style={{ fontSize: 11, color: '#9a8a8c' }} />}
                {p.name}
              </button>
              <Tag color={p.isOpen ? 'green' : 'default'} style={{ margin: 0 }}>{p.isOpen ? 'Nyitott' : 'Lezárva'}</Tag>
              {soldOut && <Tag color="red" style={{ margin: 0 }}>{total > p.stock ? `Túlfoglalva (+${total - p.stock} db)` : 'Elfogyott'}</Tag>}
              {p.price !== null && <span style={{ color: '#E5B15D', fontWeight: 'bold' }}>{formatPrice(p.price)}</span>}
              {p.stores?.length > 0
                ? p.stores.map(id => <Tag key={id} icon={<ShopOutlined />} style={{ margin: 0 }} data-termek-bolt={id}>{storeLabel(id)}</Tag>)
                : <Tag icon={<ShopOutlined />} style={{ margin: 0, color: '#9a8a8c' }}>Minden bolt</Tag>}
              {p.arrivalNotice && <Tag color="gold" icon={<NotificationOutlined />} style={{ margin: 0 }} title={`${formatHu(p.arrivalNotice.at)} – ${p.arrivalNotice.by}`} data-ertesitve>Értesítve ({p.arrivalNotice.count} fő)</Tag>}
              {p.arrivalByStore && Object.entries(p.arrivalByStore).map(([id, n]) => <Tag key={id} color="gold" icon={<ShopOutlined />} style={{ margin: 0 }} title={`${formatHu(n.at)} – ${n.by}`} data-ertesitve-bolt={id}>Megérkezett: {storeLabel(id)} ({n.count} fő)</Tag>)}
              {p.stripeUrl && <Tag color="purple" icon={<CreditCardOutlined />} style={{ margin: 0 }} title={p.stripeUrl} data-stripe-cimke>Megveszem most gomb</Tag>}
            </div>
            <div style={{ color: '#9a8a8c', fontSize: 13, marginTop: 2 }}>
              {p.releaseDate ? `Megjelenés: ${p.releaseDate} · ` : ''}Felvette: {p.createdBy || '—'}, {formatHu(p.createdAt)}
            </div>
            <div style={{ color: '#baaaac', fontSize: 13, marginTop: 2 }}>
              Limit: <b style={{ color: '#E0D6C8' }}>{p.perPersonLimit ? `${p.perPersonLimit} db / fő` : 'korlátlan'}</b>
              {p.perPersonLimit === null && <span style={{ color: '#faad14' }}> (nincs beállítva, szerkesztéssel megadható)</span>}
              {' · '}Elérhető mennyiség: <b style={{ color: '#E0D6C8' }}>{p.stock !== null ? `${p.stock} db` : 'nincs felső határ'}</b>
            </div>
            {byStore.length > 0 && (
              <div style={{ color: '#baaaac', fontSize: 13, marginTop: 2 }} data-atvetel-osszesito>
                Átvétel szerint: {byStore.map(([id, qty], i) => <span key={id}>{i > 0 && ' · '}{id ? storeLabel(id) : 'nincs megadva'}: <b style={{ color: '#E0D6C8' }}>{qty} db</b></span>)}
              </div>
            )}
            {p.description && <div style={{ color: '#baaaac', fontSize: 13, marginTop: 4, whiteSpace: 'pre-wrap' }}>{p.description}</div>}
          </div>
          <div className="text-right shrink-0">
            <div style={{ color: soldOut ? '#ff7875' : '#E5B15D', fontSize: 22, fontWeight: 'bold', lineHeight: 1.1 }}>{total}{p.stock !== null ? ` / ${p.stock}` : ''} db</div>
            <div style={{ color: '#9a8a8c', fontSize: 13 }}>{orders.length} jelentkező</div>
            {orders.length > 0 && <div style={{ color: paidOrders.length === orders.length ? '#E5B15D' : '#9a8a8c', fontSize: 13 }}>{paidOrders.length} / {orders.length} fizetve{p.price !== null && paidQty > 0 ? ` · ${formatPrice(paidQty * p.price)}` : ''}</div>}
            {orders.length > 0 && <div style={{ color: handedCount === orders.length ? '#52c41a' : '#9a8a8c', fontSize: 13 }}>{handedCount} / {orders.length} átadva</div>}
            {p.price !== null && total > 0 && <div style={{ color: '#9a8a8c', fontSize: 13 }} title="Darabszám × ár">≈ {formatPrice(total * p.price)}</div>}
          </div>
        </div>
        <div className="flex flex-wrap gap-2 mt-3">
          <Button size="small" icon={<TeamOutlined />} style={isExpanded ? { ...sideBtn, color: '#E5B15D', borderColor: '#E5B15D' } : sideBtn} onClick={() => setExpanded(e => ({ ...e, [p.id]: !e[p.id] }))}>Jelentkezők ({orders.length})</Button>
          <Button size="small" icon={<LinkOutlined />} style={sideBtn} onClick={() => copy(preorderLink(origin, p.id))} title="Csak ezt a terméket mutató link, meghirdetéshez">Link másolása</Button>
          <Button size="small" icon={<LinkOutlined />} style={sideBtn} onClick={() => copy(preorderGameLink(origin, p.category))} title={`A(z) ${p.category} összes nyitott előrendelését mutató link`}>Játék linkje</Button>
          <Button size="small" icon={<FileExcelOutlined />} style={sideBtn} href={`/api/admin-preorders/export?productId=${encodeURIComponent(p.id)}`}>Excel</Button>
          {data.messaging?.canMessage && orders.length > 0 && (
            <Button size="small" icon={<NotificationOutlined />} style={{ ...sideBtn, color: '#E5B15D', borderColor: '#5c4520' }} onClick={() => setArrival(p.id)} data-megerkezett title="E-mail a feliratkozóknak, hogy a termék megérkezett és átvehető">Megérkezett</Button>
          )}
          <Button size="small" icon={<EditOutlined />} style={sideBtn} onClick={() => openEditor(p)}>Szerkesztés</Button>
          {p.isOpen
            ? <Popconfirm title="Lezárod az előrendelést?" description="A nyilvános oldalon nem jelenik meg többé, a jelentkezések megmaradnak." onConfirm={() => setOpen(p, false)} okText="Lezárás" cancelText="Mégse"><Button size="small" icon={<LockOutlined />} style={sideBtn}>Lezárás</Button></Popconfirm>
            : <Button size="small" icon={<UnlockOutlined />} style={sideBtn} onClick={() => setOpen(p, true)}>Újranyitás</Button>}
          {!p.isOpen && <Button size="small" icon={<UpOutlined />} style={sideBtn} onClick={() => setCardOpen(c => ({ ...c, [p.id]: false }))} data-osszecsukas>Összecsukás</Button>}
          <Popconfirm title="Törlöd a terméket?" description={orders.length ? `A hozzá tartozó ${orders.length} jelentkezés is törlődik. Előtte érdemes Excelbe menteni.` : undefined} onConfirm={() => removeProduct(p)} okText="Törlés" cancelText="Mégse" okButtonProps={{ danger: true }}>
            <Button size="small" danger icon={<DeleteOutlined />}>Törlés</Button>
          </Popconfirm>
        </div>
        {isExpanded && (
          <div className="mt-3">
            <Table size="small" dataSource={orders} rowKey="id" columns={p.pickupChoice ? orderColumns : orderColumns.filter(c => c.dataIndex !== 'pickupStore')} onRow={fadeHanded} pagination={orders.length > 20 ? { pageSize: 20 } : false} scroll={{ x: 890 }} locale={{ emptyText: <span style={{ color: '#a3a3ab' }}>Még nincs jelentkező.</span> }} />
          </div>
        )}
      </div>
    );
  };

  return (
    <ConfigProvider theme={adminTheme}>
      {contextHolder}
      <MessageModal target={messageTo} status={data.messaging} onClose={() => setMessageTo(null)} />
      <div className="flex flex-col gap-4">
        <div className={`${panel} flex flex-col gap-3`}>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="primary" icon={<PlusOutlined />} style={{ color: '#000', fontWeight: 'bold' }} onClick={() => openEditor({ category: gameFilter.length === 1 ? gameFilter[0] : undefined })} disabled={data.games.length === 0}>Új termék</Button>
            <Button icon={<FileExcelOutlined />} style={sideBtn} href="/api/admin-preorders/export" disabled={data.products.length === 0}>Excel (összes termék)</Button>
            <Button icon={<LinkOutlined />} style={sideBtn} onClick={() => copy(preorderLink(origin))}>Nyilvános link másolása</Button>
            <Button icon={<EyeOutlined />} style={sideBtn} href="/elorendeles" target="_blank" rel="noopener">Megnyitás</Button>
          </div>
          <div className="flex flex-wrap items-center gap-2" data-bolt-linkek>
            <span style={{ color: '#baaaac', fontSize: 13 }}><ShopOutlined /> Bolt linkje (csak annak a boltnak az előrendelései, a helyi közösségnek):</span>
            {PREORDER_STORES.map(id => (
              <Button key={id} size="small" icon={<LinkOutlined />} style={sideBtn} onClick={() => copy(preorderStoreLink(origin, id), `${storeLabel(id)} linkje vágólapra másolva!`)} data-bolt-link={id}>{storeLabel(id)}</Button>
            ))}
          </div>
          <Text style={{ color: '#9a8a8c', fontSize: 13 }}>
            Nyilvános oldal: <span style={{ color: '#E0D6C8' }}>{preorderLink(origin)}</span> · {openCount} nyitott előrendelés. Ez az összesítő: minden játék és minden bolt előrendelése látszik rajta. A termékeknél a „Link másolása” csak azt az egy terméket, a „Játék linkje” annak a játéknak az összes előrendelését mutatja.
          </Text>
          <div className="flex flex-wrap items-center gap-3">
            <Segmented options={STATUS_OPTIONS} value={status} onChange={setStatus} />
            <Select aria-label="Szűrés játék szerint" mode="multiple" allowClear value={gameFilter} onChange={setGameFilter} options={data.games.map(g => ({ value: g, label: g }))} placeholder="Minden játék" maxTagCount="responsive" style={{ minWidth: 220, flex: 1 }} />
          </div>
        </div>

        {data.games.length === 0 && <div className={panel}><Empty description={<span style={{ color: '#baaaac' }}>Nincs olyan játék, amelynek a termékeit kezelheted.</span>} /></div>}

        {games.map(game => {
          const items = data.products.filter(p => p.category === game && matchesStatus(p));
          const all = data.products.filter(p => p.category === game);
          // A játék összes (a szűrésnek megfelelő) termékének jelentkezői egy táblázatban, termék szerint csoportosítva
          const productName = new Map(items.map(p => [p.id, p.name]));
          const gameOrders = items.flatMap(p => ordersByProduct.get(p.id) || []);
          const gameTotal = gameOrders.reduce((s, o) => s + (o.quantity || 0), 0);
          // csak lezárt előrendelés: a játék alapból összecsukva (a „Lezárt” szűrőnél nyitva, hiszen azokat keresi)
          const onlyClosed = all.length > 0 && all.every(p => !p.isOpen);
          const collapsed = !(gameShown[game] ?? !(onlyClosed && status !== 'closed'));
          const gameOpen = !collapsed && !!expandedGames[game] && items.length > 0;
          const gq = (gameQuery[game] || '').trim().toLowerCase();
          const gameRows = handedLast(gameOrders)
            .filter(o => !gq || `${productName.get(o.productId)} ${o.name} ${o.email} ${o.phone}`.toLowerCase().includes(gq))
            .map(o => ({ ...o, productName: productName.get(o.productId) }));
          const gameColumns = [
            { title: 'Termék', dataIndex: 'productName', render: (t) => <span style={{ color: '#E5B15D' }}>{t}</span>, sorter: (a, b) => a.productName.localeCompare(b.productName, 'hu'), defaultSortOrder: 'ascend' },
            ...(items.some(x => x.pickupChoice) ? orderColumns : orderColumns.filter(c => c.dataIndex !== 'pickupStore')),
          ];
          return (
            <section key={game} className={panel} aria-label={game} data-jatek-szakasz={game} data-osszecsukva={collapsed ? '' : undefined}>
              <div className="flex flex-wrap items-center justify-between gap-2" style={{ marginBottom: items.length && !collapsed ? 12 : 0 }}>
                <Title level={5} style={{ margin: 0, fontWeight: 800, color: '#f3ece3' }}>
                  <button
                    type="button"
                    disabled={items.length === 0}
                    onClick={() => (collapsed ? setGameShown(g => ({ ...g, [game]: true })) : setExpandedGames(e => ({ ...e, [game]: !e[game] })))}
                    aria-expanded={collapsed ? false : undefined}
                    title={collapsed ? 'A lezárt előrendelések megjelenítése' : items.length ? 'A játék összes jelentkezőjének megjelenítése / elrejtése' : undefined}
                    className="bg-transparent border-none p-0 flex items-center gap-2 text-left enabled:cursor-pointer enabled:hover:underline"
                    style={{ color: 'inherit', font: 'inherit', textUnderlineOffset: 4 }}
                  >
                    {items.length > 0 && (gameOpen ? <DownOutlined style={{ fontSize: 11 }} /> : <RightOutlined style={{ fontSize: 11, color: '#9a8a8c' }} />)}
                    <span style={{ width: 12, height: 12, borderRadius: '50%', background: getGameColor({ category: game }), display: 'inline-block' }} />
                    {game}
                    {all.length > 0 && <span style={{ color: '#9a8a8c', fontSize: 13, fontWeight: 'normal', fontFamily: 'inherit' }}>({all.length} {collapsed ? 'lezárt termék' : 'termék'} · {gameOrders.length} jelentkezés · {gameTotal} db)</span>}
                  </button>
                </Title>
                <span className="flex flex-wrap gap-2">
                  {onlyClosed && !collapsed && <Button size="small" icon={<UpOutlined />} style={sideBtn} onClick={() => setGameShown(g => ({ ...g, [game]: false }))} data-jatek-osszecsukas>Összecsukás</Button>}
                  {all.length > 0 && <Button size="small" icon={<FileExcelOutlined />} style={sideBtn} href={`/api/admin-preorders/export?category=${encodeURIComponent(game)}`} title={`A(z) ${game} összes termékének jelentkezői egy Excel fájlban`}>Excel</Button>}
                  <Button size="small" icon={<PlusOutlined />} style={{ ...sideBtn, color: '#E5B15D' }} onClick={() => openEditor({ category: game })}>Termék hozzáadása</Button>
                </span>
              </div>
              {gameOpen && (
                <div className="flex flex-col gap-2 mb-4 rounded-xl border p-3" style={{ borderColor: `${getGameColor({ category: game })}88`, background: '#160d0f' }}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Text style={{ color: '#E0D6C8', fontWeight: 'bold' }}>{game}: összes jelentkezés ({gameOrders.length})</Text>
                    <Input size="small" allowClear prefix={<SearchOutlined style={{ color: '#E5B15D' }} />} placeholder="Keresés: termék, név, e-mail, telefon..." value={gameQuery[game] || ''} onChange={(e) => setGameQuery(q => ({ ...q, [game]: e.target.value }))} style={{ maxWidth: 320 }} />
                  </div>
                  <Table size="small" dataSource={gameRows} rowKey="id" columns={gameColumns} onRow={fadeHanded} pagination={gameRows.length > 25 ? { pageSize: 25 } : false} scroll={{ x: 1030 }} locale={{ emptyText: <span style={{ color: '#a3a3ab' }}>{gameOrders.length ? 'Nincs találat.' : 'Még nincs jelentkező.'}</span> }} />
                </div>
              )}
              {collapsed ? null : items.length > 0
                ? <div className="flex flex-col gap-3">{items.map(renderProduct)}</div>
                : all.length > 0 && <Text style={{ color: '#a3a3ab', fontStyle: 'italic', fontSize: 13 }}>Nincs a szűrésnek megfelelő termék.</Text>}
            </section>
          );
        })}
      </div>

      {arrival && productById.get(arrival) && (
        <ArrivalNoticeModal
          product={productById.get(arrival)}
          orders={ordersByProduct.get(arrival) || []}
          canSend={!!data.messaging?.send}
          signer={data.me || ''}
          post={post}
          onClose={() => setArrival(null)}
          onSent={(res) => {
            setArrival(null);
            if (res.sent) messageApi.success(`Kiment ${res.sent} levél.`);
            if (res.later) messageApi.warning({ content: `${res.later} levél a napi korlát miatt ma nem ment ki. Holnap a „Megérkezett” gombbal folytathatod: aki már megkapta, nem kapja meg újra.`, duration: 12 });
            if (res.failed?.length) messageApi.warning({ content: `${res.failed.length} levél nem ment ki: ${res.failed.join(', ')}. Később újra megpróbálhatod: aki már megkapta, az nem kapja meg újra.`, duration: 10 });
            load();
          }}
        />
      )}

      <Modal
        title={<span style={{ fontWeight: 800, color: '#f3ece3' }}>{editing?.id ? 'Termék szerkesztése' : 'Új előrendelhető termék'}</span>}
        open={editing !== null}
        onCancel={() => { setEditing(null); form.resetFields(); }}
        onOk={() => form.submit()}
        okText={editing?.id ? 'Mentés' : 'Felvétel'}
        cancelText="Mégse"
        confirmLoading={saving}
        okButtonProps={{ style: { color: '#000', fontWeight: 'bold' } }}
        closeIcon={<CloseOutlined style={{ color: '#E5B15D' }} />}
        forceRender
      >
        <Form form={form} layout="vertical" onFinish={save} requiredMark={false} className="mt-4">
          <Form.Item name="category" label="Játék" rules={[{ required: true, message: 'Válassz játékot!' }]}>
            <Select options={data.games.map(g => ({ value: g, label: g }))} placeholder="Melyik játékhoz tartozik?" />
          </Form.Item>
          <Form.Item name="name" label="Termék / kiegészítő neve" rules={[{ required: true, whitespace: true, message: 'Add meg a termék nevét!' }]}>
            <Input maxLength={PRODUCT_NAME_MAX} placeholder="Pl.: Ascended Heroes Elite Trainer Box" />
          </Form.Item>
          <div className="grid gap-x-4 sm:grid-cols-2">
            <Form.Item name="stock" label="Elérhető mennyiség (nem kötelező)" extra="Összesen ennyi darab rendelhető elő. Ha üresen hagyod, nincs felső határ.">
              <InputNumber min={1} max={PRODUCT_STOCK_MAX} precision={0} suffix="db" placeholder="Nincs felső határ" style={{ width: '100%' }} />
            </Form.Item>
            <Form.Item name="perPersonLimit" label="Limit személyenként" rules={[{ required: true, message: 'Add meg a limitet (0 = korlátlan)!' }]} extra="Kötelező. A 0 korlátlant jelent. Az azonos e-mail cím és az azonos telefonszám is egy vásárlónak számít.">
              <InputNumber min={0} max={PRODUCT_LIMIT_MAX} precision={0} suffix="db / fő" placeholder="0 = korlátlan" style={{ width: '100%' }} />
            </Form.Item>
          </div>
          <Form.Item name="price" label="Ár (nem kötelező)" extra="Darabonkénti ár forintban. A vásárló a termék mellett és a végösszegnél is látja.">
            <InputNumber min={0} max={PRODUCT_PRICE_MAX} precision={0} step={500} suffix="Ft" placeholder="Pl.: 25000" style={{ width: '100%' }} formatter={(val) => (val === undefined || val === null || val === '' ? '' : String(val).replace(/\B(?=(\d{3})+(?!\d))/g, ' '))} parser={(val) => String(val || '').replace(/\D/g, '')} />
          </Form.Item>
          <Form.Item name="stores" label="Bolt (nem kötelező)" extra="Melyik boltban vehető át. Ha üresen hagyod, mindegyikben. A bolt linkjén csak az ott átvehető termékek látszanak, az összesítőn minden.">
            <Select mode="multiple" allowClear placeholder="Minden bolt" options={PREORDER_STORES.map(id => ({ value: id, label: storeLabel(id) }))} data-bolt-valaszto />
          </Form.Item>
          <Form.Item name="stripeUrl" label="Stripe fizetési link (nem kötelező)"
            extra="Ha megadod, a vásárló a „Megveszem most” gombbal rögtön fizethet. A gombra kattintva bekerül a jelentkezők közé akkor is, ha végül nem fizet. Később is hozzáadható, átírható, vagy üresre törölve kivehető."
            rules={[{ validator: (_, v) => { const r = normalizeStripeUrl(v); return r.error ? Promise.reject(new Error(r.error)) : Promise.resolve(); } }]}>
            <Input maxLength={STRIPE_URL_MAX} placeholder="https://buy.stripe.com/…" inputMode="url" autoCapitalize="none" allowClear />
          </Form.Item>
          <Form.Item name="releaseDate" label="Megjelenés (nem kötelező)">
            <Input maxLength={PRODUCT_RELEASE_MAX} placeholder="Pl.: 2026. november 14." />
          </Form.Item>
          <Form.Item name="description" label="Leírás (nem kötelező)" extra="Pl. tartalom, átvétel módja. A nyilvános oldalon a termék alatt jelenik meg.">
            <Input.TextArea maxLength={PRODUCT_DESC_MAX} autoSize={{ minRows: 3, maxRows: 8 }} />
          </Form.Item>
        </Form>
      </Modal>
    </ConfigProvider>
  );
}
