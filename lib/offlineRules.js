const PAGES = [
  /^\/$/,
  /^\/(naptar|hirek|galeria|liga|elorendeles|asztalfoglalas|aszf|adatkezeles|impresszum)$/,
  /^\/(hirek|galeria|liga|esemeny)\/[^/]+$/,
  /^\/pokemon\/prerelease-[a-z]+$/,
];

// Csak ezek a nyilvános oldalak menthetők. Ami paramétert kap (leiratkozó és megerősítő linkek, fizetés), az soha,
// és az admin sem: személyes adat nem maradhat a készüléken.
export const isSavedPage = (url) => !url.search && PAGES.some(re => re.test(url.pathname));
export const isPublicData = (url) => url.pathname === '/api/public-data';
export const isBuildAsset = (url) => url.pathname.startsWith('/_next/static/');
export const isPublicAsset = (url, destination) => !url.pathname.startsWith('/api/') && ['image', 'font', 'style', 'script'].includes(destination);
