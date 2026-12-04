"use client";
import { Typography, Divider, ConfigProvider } from "antd";
import { useState } from "react";
import { SearchOutlined } from "@ant-design/icons";
import { S } from '@/app/styles';
import { tavernTheme } from './shared';
import { PublicModals } from './PublicModals';
import { EventList } from './EventList';

const { Title, Text } = Typography;

export const SearchResults = ({ app, query }) => {
  const [now] = useState(() => Date.now());
  const events = app.tournaments || [];
  const time = (e) => new Date(e.date).getTime() || 0;
  // Előbb a közelgő események (legkorábbi elöl), utána a múltbeliek (legfrissebb elöl)
  const upcoming = events.filter(e => time(e) >= now).sort((a, b) => time(a) - time(b));
  const past = events.filter(e => time(e) < now).sort((a, b) => time(b) - time(a));
  const sorted = [...upcoming, ...past];

  return (
    <ConfigProvider theme={tavernTheme}>
      <div>
        <Title level={2} style={S.sectionTitle}><SearchOutlined style={S.titleIcon} /> Keresési találatok</Title>
        <Divider style={S.divider} />
        {sorted.length > 0 ? (
          <EventList tournamentsData={sorted} app={app} />
        ) : (
          <div style={{ textAlign: 'center', padding: '30px 0' }}>
            <Text style={{ color: '#a3a3ab', fontStyle: 'italic' }}>Nincs találat a(z) „{query}” keresésre.</Text>
          </div>
        )}
        <PublicModals app={app} />
      </div>
    </ConfigProvider>
  );
};
