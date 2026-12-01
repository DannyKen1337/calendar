// A naptár és az admin közös felületi elemei (2026-12-01 óta témánként a components/calendar/ mappában; ez a fájl csak
// továbbadja őket, hogy a régi importok – '@/app/components' – változatlanul működjenek). FONTOS: új kódban a
// components/calendar/<darab> fájlból importálj közvetlenül, mert ez a továbbadó fájl a nem használt darabokat is
// betölti (a nyilvános naptárba az admin ablakait is: +110 KB JavaScript).
export * from '@/components/calendar/shared';
export * from '@/components/calendar/PublicModals';
export * from '@/components/calendar/EventList';
export * from '@/components/calendar/CalendarView';
export * from '@/components/calendar/SearchResults';
export * from '@/components/calendar/AddParticipantForm';
export * from '@/components/calendar/ChangelogModal';
export * from '@/components/calendar/AdminModals';
