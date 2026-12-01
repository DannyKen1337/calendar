"use client";
import { useState } from "react";
import { Button, Space, Form, Input, Checkbox } from "antd";
import { PlusOutlined, CloseOutlined, UserAddOutlined } from "@ant-design/icons";
import useIsPhone from '@/lib/useIsPhone';

// Versenyző gyors hozzáadása a "Jelentkezők" ablakban (helyszíni / telefonos jelentkezés). Az e-mail opcionális.
// Hozzáadás után az űrlap kiürül és a felhasználónév mezőre ugrik, így egymás után többen is gyorsan felvehetők.
export const AddParticipantForm = ({ event, app }) => {
  const [form] = Form.useForm();
  const [saving, setSaving] = useState(false);
  // telefonon alapból csukva (a jelentkezők listája a fontosabb), gépen nyitva; kinyitáskor a felhasználónévre ugrik
  const phone = useIsPhone();
  const [open, setOpen] = useState(false);
  const isFull = event.current_players >= event.max_players;

  const submit = async (values) => {
    setSaving(true);
    const ok = await app.adminAddRegistration(event._id || event.id, {
      username: values.username || '',
      name: values.name || '',
      email: values.email || '',
      attended: !!values.attended,
      overCapacity: !!values.overCapacity,
    });
    setSaving(false);
    if (ok) {
      form.resetFields(['username', 'name', 'email']);
      form.getFieldInstance('username')?.focus?.();
    }
  };

  if (phone && !open) {
    return (
      <Button block size="large" icon={<UserAddOutlined />} onClick={() => setOpen(true)} style={{ marginBottom: 16, minHeight: 48, color: '#E5B15D', borderColor: '#5c4520', fontWeight: 700 }} data-hozzaadas-nyit>
        Versenyző hozzáadása
      </Button>
    );
  }

  return (
    <div className="bg-[#2B1A1C] rounded-xl border border-[#4A2E33] p-4 mb-4" data-hozzaadas>
      <div className="flex items-center justify-between" style={{ color: '#E5B15D', fontWeight: 'bold', marginBottom: 10 }}>
        <span><UserAddOutlined /> Versenyző hozzáadása</span>
        {phone && <Button type="text" size="small" icon={<CloseOutlined />} onClick={() => setOpen(false)} aria-label="Hozzáadás bezárása" style={{ color: '#9a8a8c', minWidth: 44, minHeight: 44 }} />}
      </div>
      <Form form={form} layout="vertical" onFinish={submit} requiredMark={false} initialValues={{ attended: false, overCapacity: false }}>
        <div className="grid gap-x-3 sm:grid-cols-3">
          <Form.Item
            name="username"
            label="Felhasználónév"
            style={{ marginBottom: 8 }}
            dependencies={['name']}
            rules={[({ getFieldValue }) => ({
              validator(_, value) {
                const v = String(value || '').trim();
                if (!v && !String(getFieldValue('name') || '').trim()) return Promise.reject(new Error('Felhasználónév vagy teljes név kell.'));
                if (v && !/^[\p{L}\p{N} ._-]{2,24}$/u.test(v)) return Promise.reject(new Error('2-24 karakter: betű, szám, szóköz, . _ -'));
                return Promise.resolve();
              },
            })]}
          >
            <Input placeholder="Nyilvánosan ez látszik" maxLength={24} autoFocus={!phone || open} />
          </Form.Item>
          <Form.Item name="name" label="Teljes név" style={{ marginBottom: 8 }}>
            <Input placeholder="Csak a szervezők látják" maxLength={120} />
          </Form.Item>
          <Form.Item name="email" label="E-mail (nem kötelező)" style={{ marginBottom: 8 }} rules={[{ type: 'email', message: 'Érvénytelen e-mail cím.' }]}>
            <Input placeholder="nev@pelda.hu" />
          </Form.Item>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Space wrap size={16}>
            <Form.Item name="attended" valuePropName="checked" noStyle><Checkbox>Megjelent (helyszíni jelentkezés)</Checkbox></Form.Item>
            {isFull && <Form.Item name="overCapacity" valuePropName="checked" noStyle><Checkbox>Létszámon felül is aktív (nem várólistára)</Checkbox></Form.Item>}
          </Space>
          <Button type="primary" htmlType="submit" icon={<PlusOutlined />} loading={saving} style={{ color: '#000', fontWeight: 'bold' }}>Hozzáadás</Button>
        </div>
        {isFull && <div style={{ color: '#faad14', fontSize: 12, marginTop: 8 }}>Az esemény betelt ({event.current_players} / {event.max_players}) – a jelölőnégyzet nélkül a versenyző várólistára kerül.</div>}
      </Form>
    </div>
  );
};
