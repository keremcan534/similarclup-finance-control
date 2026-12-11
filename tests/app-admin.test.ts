// Uygulama pages (server/app-admin.ts) against a stand-in app API: the panel calls it with its key and names the
// signed-in user, only for users whose role has the page's permission; the app's file addresses come back as this
// server's; an upload streams through to the storage address the app gives; the app's own refusals come back as
// they are; without a link the pages say so. Existing roles get the new permission once (002_app_permissions.sql).
import assert from 'node:assert/strict';
import { createServer, type IncomingMessage } from 'node:http';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, before, test } from 'node:test';
import type { AddressInfo } from 'node:net';

import { APP_ROUTES, UPLOAD_TIMEOUT_MS, appLink, localFiles, withPlay } from '../server/app-admin.ts';
import { createApp } from '../server/app.ts';
import { PASSWORD, setup } from './helpers.ts';

const KEY = 'k'.repeat(64);
type Seen = { method: string; path: string; key: string | undefined; user: any; body: string; headers: IncomingMessage['headers'] };
const seen: Seen[] = [];
const stored = new Map<string, { body: Buffer; type: string; length: string | undefined; chunked: boolean }>();
const ICON = Buffer.from(Array.from({ length: 3000 }, (_, i) => i % 251));
let appBase = '';
let refuse: { status: number; error: string; extra?: Record<string, unknown> } | null = null;

// The stand-in app: its admin API (key checked), the storage's signed PUT, and its public files.
const fakeApp = createServer(async (req, res) => {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  const body = Buffer.concat(chunks);
  const url = new URL(req.url ?? '/', 'http://x');
  const json = (status: number, data: unknown) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(data));
  if (req.method === 'PUT' && url.pathname.startsWith('/bucket/')) {
    stored.set(url.pathname.slice(8), { body, type: String(req.headers['content-type']), length: req.headers['content-length'], chunked: req.headers['transfer-encoding'] === 'chunked' });
    return res.writeHead(200).end();
  }
  if (url.pathname.startsWith('/api/media/f/') || url.pathname.startsWith('/api/fx/')) {
    const m = /^bytes=(\d+)-(\d*)$/.exec(String(req.headers.range ?? ''));
    if (m) {
      const from = Number(m[1]);
      const to = m[2] ? Number(m[2]) : ICON.length - 1;
      return res.writeHead(206, { 'content-type': 'image/png', 'content-length': String(to - from + 1), 'content-range': `bytes ${from}-${to}/${ICON.length}`, 'accept-ranges': 'bytes' }).end(ICON.subarray(from, to + 1));
    }
    return res.writeHead(200, { 'content-type': 'image/png', 'content-length': String(ICON.length) }).end(ICON);
  }
  let user = null;
  try {
    user = JSON.parse(Buffer.from(String(req.headers['x-panel-user']), 'base64url').toString('utf8'));
  } catch {}
  seen.push({ method: req.method ?? '', path: url.pathname + url.search, key: req.headers['x-panel-key'] as string | undefined, user, body: body.toString('utf8'), headers: req.headers });
  if (req.headers['x-panel-key'] !== KEY) return json(401, { error: 'Panel anahtarı geçersiz' });
  if (refuse) return json(refuse.status, { error: refuse.error, ...refuse.extra });
  if (req.method === 'GET' && url.pathname === '/api/admin/gifts') {
    return json(200, {
      gifts: [{ id: 'a1', name: 'Yüzük', price: 4999, cat: 'hot', icon: `${appBase}/api/media/f/gifticon/u1/x.png`, video: { url: '/api/fx/g/a1.mp4?v=abcdef012345', bytes: 10, ms: 5000 }, job: null }],
      limits: { priceMax: 1_000_000 },
      convert: true,
      svga: true,
      storage: true,
    });
  }
  if (req.method === 'POST' && url.pathname === '/api/media/upload-url') {
    const b = JSON.parse(body.toString('utf8'));
    return json(200, { uploadUrl: `${appBase}/bucket/${b.kind}-1?X-Amz-Signature=x`, headers: { 'content-type': b.contentType }, publicUrl: `${appBase}/api/media/f/${b.kind}/u1/new`, expiresIn: 600 });
  }
  // A file from a link: the app answers the stored address at its own name (files out), as the real one does.
  if (req.method === 'POST' && url.pathname === '/api/admin/gifts/fetch') {
    const b = JSON.parse(body.toString('utf8'));
    return json(200, { url: `${appBase}/api/media/f/gifticon/u1/linked.png`, link: b.url, kind: 'gifticon', type: 'image/png', bytes: 3000, video: null, svga: false });
  }
  // Şanslı hediye ayarı: the packages and each one's icon and video (the app's lucky-art.mjs), and a file from a link.
  if (req.method === 'GET' && url.pathname === '/api/admin/lucky') {
    return json(200, {
      config: { gifts: [{ id: 'lk1', name: 'Şans Yoncası', emoji: '🍀', price: 20, enabled: true, tiers: [{ mult: 0, weight: 100_000 }], since: 1 }], dailyPayoutLimit: 20_000_000, announceFrom: 50, sharePct: 10 },
      on: false,
      version: 3,
      art: [{ id: 'lk1', icon: `${appBase}/api/media/f/gifticon/u1/yonca.png`, iconLink: null, video: { url: '/api/fx/l/lk1.mp4?v=0123456789ab', bytes: 10, ms: 4000 }, videoLink: null, job: { status: 'failed', error: 'Saydam değil', preview: `${appBase}/api/media/f/giftsource/u1/onizleme.mp4` }, original: { icon: '/api/fx/art/gifts/lk1.webp' }, updatedAt: null }],
      artLimits: { iconBytes: 2_000_000, iconMinPx: 128, iconMaxPx: 4096, videoBytes: 10_000_000, sourceBytes: 500_000_000, svgaBytes: 100_000_000, videoMinMs: 1000, videoMaxMs: 15000, fills: [0.45, 0.6, 0.8, 1] },
      convert: true,
      svga: true,
      storage: true,
      // As the other reads' echo (para sayfaları checks where each went).
      path: url.pathname + url.search,
    });
  }
  if (req.method === 'POST' && url.pathname === '/api/admin/lucky/fetch') {
    const b = JSON.parse(body.toString('utf8'));
    return json(200, { url: `${appBase}/api/media/f/giftsource/u1/linked.svga`, link: b.url, kind: 'giftsource', type: 'application/x-svga', bytes: 4000, video: 'source', svga: true });
  }
  if (req.method === 'POST' && url.pathname === '/api/admin/emoji/fetch') {
    const b = JSON.parse(body.toString('utf8'));
    return json(200, { url: `${appBase}/api/media/f/stickerart/u1/linked.png`, link: b.url, kind: 'image', type: 'image/png', bytes: 2000 });
  }
  // Ana sayfa › Canlı (the app's server-load.mjs GET /api/admin/live-now).
  if (req.method === 'GET' && url.pathname === '/api/admin/live-now') {
    return json(200, {
      at: '2026-12-10T10:00:00.000Z', onlineMinutes: 10, online: 37, rooms: 4, voice: 21, speakers: 9, voiceSource: 'livekit',
      calls: { voice: 2, video: 3 }, server: { cores: 2, memGb: 12, cpu: 18.4, mem: 41.2, sampledAt: null, disk: { pct: 23.5, usedGb: 10.6, totalGb: 45 } },
    });
  }
  if (req.method === 'POST' && url.pathname.startsWith('/api/admin/gifts')) return json(200, { gift: { id: 'a2', ...JSON.parse(body.toString('utf8') || '{}') } });
  // Bağ işaretleri (the app's bond-looks.mjs): Çift's Lv3 design, and an SVGA turned into its two pictures.
  if (req.method === 'GET' && url.pathname === '/api/admin/bond-looks') {
    return json(200, {
      kinds: [{ kind: 'cift', label: 'Çift' }, { kind: 'kanka', label: 'Kanka' }],
      levels: 20,
      looks: [{ kind: 'cift', level: 3, art: { url: `${appBase}/api/media/f/shopframe/u1/kalp.png`, v: '0123456789ab', px: 256 }, motion: { url: `${appBase}/api/media/f/shopframe/u1/kalp.webp`, v: 'ba9876543210', px: 256, bytes: 90_000 }, size: 1.5, updatedAt: null }],
      limits: { artBytes: 4_194_304, artPxMin: 64, artPxMax: 1024, servePx: 512, serveBytes: 524_288, motionBytes: 3_145_728, motionPxMin: 64, motionPxMax: 512, sizeMin: 1, sizeMax: 3, types: ['image/png', 'image/webp'] },
      storage: true,
      svga: true,
    });
  }
  if (req.method === 'POST' && url.pathname === '/api/admin/bond-looks/svga') {
    return json(200, { art: `${appBase}/api/media/f/shopframe/u1/bond-x.png`, motion: `${appBase}/api/media/f/shopframe/u1/bond-x.webp`, px: 256, bytes: 120_000 });
  }
  // Dans Pisti (the app's dance.mjs): a song that came with the app's server (its address in front) and one the team added.
  if (req.method === 'GET' && url.pathname === '/api/admin/dance') {
    return json(200, {
      on: false,
      tracks: [
        { id: '1', title: 'Gece Işıkları', artist: 'Similar Club', seconds: 120, bpm: 128, beatMs: 0, url: `${appBase}/api/fx/d/gece-isiklari.mp3?v=0123456789ab`, size: 1_680_741, enabled: true, own: true, createdAt: '2026-12-03T10:00:00.000Z' },
        { id: '7', title: 'Bizim Şarkı', artist: '', seconds: 96, bpm: 100.5, beatMs: 250, url: `${appBase}/api/media/f/dancemusic/u1/sarki.mp3`, size: 900_000, enabled: false, own: false, createdAt: '2026-12-03T11:00:00.000Z' },
      ],
      floors: 2,
      limits: { bpmMin: 90, bpmMax: 180, secondsMin: 20, secondsMax: 1200, bytes: 20_971_520, tracks: 100, loopBeats: 16, loopBpm: 120 },
    });
  }
  if (req.method === 'POST' && url.pathname === '/api/admin/dance/track') {
    const b = JSON.parse(body.toString('utf8'));
    return json(200, { track: { own: false, artist: '', ...b, id: b.id ?? '8' } });
  }
  // İz türleri (the app's mark-kinds.mjs): a kind with its overlay at the app's storage address.
  if (req.method === 'GET' && url.pathname === '/api/admin/mark-kinds') {
    return json(200, {
      kinds: [{ kind: 'kirik-cam', name: 'Kırık Cam', art: { url: `${appBase}/api/media/f/markart/u1/cam.png`, v: '0123456789ab', px: 512, bytes: 69_156, checked: true, stats: { clear: 0.78, face: 0 } }, minutes: 1440, stack: 'refresh', enabled: true, gifts: [{ id: 'p8', name: 'Terlik Geldi!', role: 'leave', minutes: 1440, enabled: true }], showing: 3, updatedAt: null }],
      limits: { nameMax: 24, minutes: { min: 5, max: 10_080 }, bytes: 2_097_152, types: ['image/png', 'image/webp'], minPx: 256, maxPx: 2048, servePx: 512, serveBytes: 307_200, clearMin: 0.3, faceMax: 0.2, faceRadius: 0.3, stacks: ['refresh', 'replace'] },
      on: true,
      hours: 24,
    });
  }
  // A family's chat (the app's family-admin.mjs, Aile Faz 2): a photo at the app's own address, a line a manager deleted.
  if (req.method === 'GET' && url.pathname === '/api/admin/families/chat') {
    return json(200, {
      messages: [
        { id: '41', kind: 'image', text: '📷 Fotoğraf', media: { url: `${appBase}/api/media/f/familychat/u1/foto.jpg`, ms: null }, at: '2026-11-29T14:05:00.000Z', author: { name: 'Ayşe', no: '10482930' }, pinned: false, deleted: null },
        { id: '40', kind: 'text', text: 'Küfürlü söz', media: null, at: '2026-11-29T14:00:00.000Z', author: { name: 'Ayşe', no: '10482930' }, pinned: false, deleted: { at: '2026-11-29T14:01:00.000Z', by: { name: 'Mehmet', no: '10057925' } } },
      ],
      more: true,
      path: url.pathname + url.search,
    });
  }
  // A family's points (the app's family-score.mjs, Aile Faz 3): the level spread over the family (its `name` is the
  // level's), a member's chat points, a correction taken back; and Görev merkezi's tasks.
  if (req.method === 'GET' && url.pathname === '/api/admin/families/score') {
    return json(200, {
      family: { id: '12', name: 'Güçlenen Aile', xp: 16_250, abp: 90, seededAt: '2026-11-29T09:00:00.000Z', level: 3, capacity: 50, from: 15_000, next: 35_000, nextName: 'Köklü Aile', on: true },
      events: [
        { id: '902', metric: 'chat', label: 'Geçerli sohbet mesajı', person: { name: 'Ayşe', no: '10482930' }, akp: 5, axp: 5, abp: 0, at: '2026-11-29T14:05:00.000Z', actor: null, reason: null, reversed: null, held: true },
        { id: '901', metric: 'staff', label: 'Yönetim düzeltmesi', person: null, akp: 0, axp: -500, abp: 0, at: '2026-11-29T14:00:00.000Z', actor: { name: 'Finance Control', no: '10100000' }, reason: 'Hileli sohbet', reversed: { at: '2026-11-29T14:30:00.000Z', reason: 'Yanlış aile' } },
      ],
      more: true,
      path: url.pathname + url.search,
    });
  }
  if (req.method === 'GET' && url.pathname === '/api/admin/families/tasks') {
    return json(200, {
      tasks: [{ id: 'ortak-oda', name: 'Birlikte odada', description: 'Bugün 10 farklı üye aile odasında 10 dakika kalsın', scope: 'family', metric: 'members', goal: 10, each: 10, akp: 0, abp: 50, minMembers: 5, startsAt: null, endsAt: null, active: true, sort: 70 }],
      metrics: ['visit', 'chat', 'room_min', 'peers', 'voice_sec', 'gift_coins', 'members', 'members_chat', 'members_visit'],
      path: url.pathname + url.search,
    });
  }
  // Aile Mücadelesi (the app's family-compete.mjs, Aile Faz 4): a disputed one (who disputed by name and 8-digit ID)
  // and one running, its score live.
  if (req.method === 'GET' && url.pathname === '/api/admin/families/challenges') {
    const side = (id: string, name: string, score: number | null, parts: Record<string, number> | null) => ({ id, name, tag: '', emblem: 'cadir', color: 'turkuaz', score, parts });
    return json(200, {
      challenges: [
        { id: '7', status: 'disputed', rawStatus: 'disputed', days: 3, startsOn: '2026-12-01', endsOn: '2026-12-04', from: side('12', 'Gece Kuşları', 420, { room: 180, chat: 100, peers: 30, tasks: 40, people: 60, gifts: 10 }), to: side('15', 'Sabah Yıldızları', 300, { room: 100, chat: 80, peers: 30, tasks: 0, people: 90, gifts: 0 }), winner: '12', createdAt: '2026-11-30T10:00:00.000Z', disputeUntil: null, dispute: { at: '2026-12-04T08:00:00.000Z', text: 'Karşı aile sahte hesaplarla sohbet etti' }, disputeBy: { name: 'Ayşe', no: '10482930' }, resolveReason: null },
        { id: '9', status: 'live', rawStatus: 'accepted', days: 7, startsOn: '2026-11-29', endsOn: '2026-12-06', from: side('20', 'Kervan', 95, { room: 40, chat: 20, peers: 0, tasks: 0, people: 30, gifts: 5 }), to: side('21', 'Yolcu', 60, { room: 0, chat: 30, peers: 0, tasks: 0, people: 30, gifts: 0 }), winner: null, createdAt: '2026-11-28T10:00:00.000Z', disputeUntil: null, dispute: null, disputeBy: null, resolveReason: null },
      ],
      path: url.pathname + url.search,
    });
  }
  // The collection and Birlik Anıtı (the app's family-eco.mjs, Aile Faz 5): a family piece from an Anıt stage for 30
  // days, a member's title that stays; a family's months (stages with when), what it holds (one taken back) and what
  // its members hold (a person by name and 8-digit ID; one kept from another family).
  if (req.method === 'GET' && url.pathname === '/api/admin/families/items') {
    return json(200, {
      items: [
        { id: 'anit-kule', kind: 'chat_theme', kindName: 'Sohbet teması', scope: 'family', name: 'Işık Kulesi', description: 'Birlik Anıtı’nın dördüncü aşaması (30 gün)', art: 'bolt', colors: ['#3DD6C6', '#2A7FFF'], source: 'monument', requirement: 4, days: 30, keeps: false, active: true, sort: 100 },
        { id: 'unvan-sadik', kind: 'title', kindName: 'Unvan', scope: 'member', name: 'Sadık Üye', description: 'Kişisel Lv.3', art: 'heart', colors: ['#FF5FA2', '#7C5CFF'], source: 'member_level', requirement: 3, days: null, keeps: true, active: true, sort: 200 },
      ],
      kinds: { badge: 'Rozet', frame: 'Çerçeve', chat_theme: 'Sohbet teması', medal: 'Madalya', title: 'Unvan', cover: 'Kapak', room_theme: 'Oda teması', entry: 'Giriş efekti', emoji: 'Emoji' },
      path: url.pathname + url.search,
    });
  }
  if (req.method === 'GET' && url.pathname === '/api/admin/families/monument') {
    return json(200, {
      seasons: [{ season: '2026-11-01', points: 7_250, stage: 4, reached: { 1: '2026-11-03T18:00:00.000Z', 2: '2026-11-09T20:00:00.000Z', 3: '2026-11-17T19:00:00.000Z', 4: '2026-11-28T21:00:00.000Z' } }],
      owned: [
        { item: { id: 'anit-kule', kind: 'chat_theme', kindName: 'Sohbet teması', scope: 'family', name: 'Işık Kulesi', art: 'bolt', colors: ['#3DD6C6', '#2A7FFF'], source: 'monument', requirement: 4, days: 30, keeps: false, active: true, sort: 100 }, since: '2026-11-28T21:00:00.000Z', until: '2026-12-28T21:00:00.000Z', revoked: null, source: '2026-11-01:4' },
        { item: { id: 'eski-parca' }, since: '2026-11-01T10:00:00.000Z', until: null, revoked: '2026-11-02T10:00:00.000Z', source: 'staff' },
      ],
      memberOwned: [
        { item: { id: 'unvan-sadik', kind: 'title', kindName: 'Unvan', scope: 'member', name: 'Sadık Üye', art: 'heart', colors: ['#FF5FA2', '#7C5CFF'], source: 'member_level', requirement: 3, days: null, keeps: true, active: true, sort: 200 }, person: { name: 'Ayşe', id: '10057925' }, here: true, since: '2026-11-20T10:00:00.000Z', until: null, revoked: null, source: 'member_level', equipped: true },
        { item: { id: 'unvan-sadik', kind: 'title', kindName: 'Unvan', scope: 'member', name: 'Sadık Üye', art: 'heart', colors: ['#FF5FA2', '#7C5CFF'], source: 'member_level', requirement: 3, days: null, keeps: true, active: true, sort: 200 }, person: { name: 'Can', id: '10057926' }, here: false, since: '2026-10-02T10:00:00.000Z', until: null, revoked: null, source: 'staff', equipped: false },
      ],
      memberOwnedMore: true,
      path: url.pathname + url.search,
    });
  }
  // Aile güvenliği (the app's family-guard.mjs, Aile Faz 6): a held flag with an appeal and an open one; a decision
  // answers how many movements it took back, the scan how many it found and the counts.
  if (req.method === 'GET' && url.pathname === '/api/admin/families/suspicions') {
    return json(200, {
      suspicions: [
        { id: '2', family: { id: '12', name: 'Gece Kuşları', tag: 'GK' }, person: { name: 'Ece', no: '104829301459' }, kind: 'gift_ring', kindName: 'Karşılıklı büyük hediye', detail: { with: '10482931', sent: 25_000, received: 22_400 }, firstAt: '2026-11-26T10:00:00.000Z', lastAt: '2026-11-29T10:00:00.000Z', status: 'held', reason: 'Hediyeler inceleniyor', decided: { at: '2026-11-29T11:00:00.000Z', by: { name: 'Finance Control · Ops', no: null } }, appeal: { text: 'Kardeşimle birbirimize doğum günü hediyesi gönderdik.', at: '2026-11-29T20:00:00.000Z' } },
        { id: '1', family: { id: '12', name: 'Gece Kuşları', tag: 'GK' }, person: { name: 'Can', no: '10482931' }, kind: 'shared_device', kindName: 'Aynı cihazdan birden çok üye', detail: { accounts: 3 }, firstAt: '2026-11-28T10:00:00.000Z', lastAt: '2026-11-30T09:00:00.000Z', status: 'open', reason: null, decided: null, appeal: null },
      ],
      more: true,
      counts: { open: 1, held: 1 },
      kinds: { shared_device: 'Aynı cihazdan birden çok üye', join_hop: 'Sık aile değiştirme', gift_ring: 'Karşılıklı büyük hediye', reward_hop: 'Birçok ailede görev ödülü' },
      path: url.pathname + url.search,
    });
  }
  if (req.method === 'POST' && url.pathname === '/api/admin/families/suspicions/decide') {
    const action = JSON.parse(body.toString('utf8') || '{}').action;
    return json(200, { ok: true, reversed: action === 'reverse' ? 4 : 0, released: action === 'release' ? 6 : 0 });
  }
  if (req.method === 'POST' && url.pathname === '/api/admin/families/suspicions/scan') return json(200, { found: 2, fresh: 1, off: false, counts: { open: 3, held: 1 } });
  // The other admin routes (Para çekme, Ajans ödemeleri, İadeler, Canlı ayarlar, sunucu durumu): an echo.
  if (url.pathname.startsWith('/api/admin/')) return json(200, { ok: true, path: url.pathname + url.search });
  json(404, { error: 'Bulunamadı' });
});

const env = setup();
const dataDir = mkdtempSync(join(tmpdir(), 'fc-app-'));
let panel: ReturnType<typeof createApp>;
let unlinked: ReturnType<typeof createApp>;
let base = '';
let baseOff = '';

before(async () => {
  await new Promise<void>((r) => fakeApp.listen(0, '127.0.0.1', r));
  appBase = `http://127.0.0.1:${(fakeApp.address() as AddressInfo).port}`;
  // Two-step verification is required in production; these tests log in with a password alone (security.test.ts tests it).
  panel = createApp(env.db, { dataDir, dbPath: ':memory:', cookieSecure: false, mfaOptional: true, appLink: { url: appBase, key: KEY } });
  unlinked = createApp(env.db, { dataDir, dbPath: ':memory:', cookieSecure: false, mfaOptional: true, appLink: null });
  await new Promise<void>((r) => panel.listen(0, '127.0.0.1', r));
  await new Promise<void>((r) => unlinked.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(panel.address() as AddressInfo).port}`;
  baseOff = `http://127.0.0.1:${(unlinked.address() as AddressInfo).port}`;
});
after(() => {
  panel.close();
  unlinked.close();
  fakeApp.close();
  rmSync(dataDir, { recursive: true, force: true });
});

async function call(method: string, path: string, body?: unknown, headers: Record<string, string> = {}, at = base) {
  const res = await fetch(at + path, { method, headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await res.text();
  let json: any = text;
  try {
    json = JSON.parse(text);
  } catch {}
  return { status: res.status, json };
}
async function loginAs(email: string) {
  const r = await call('POST', '/api/auth/login', { email, password: PASSWORD });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  return { authorization: `Bearer ${r.json.token}` };
}

test('bağlantı ortamdan: adres ve en az 32 karakterlik anahtar', () => {
  assert.deepEqual(appLink({ FC_APP_API_URL: 'http://127.0.0.1:7890/', FC_APP_API_KEY: KEY }), { url: 'http://127.0.0.1:7890', key: KEY });
  assert.equal(appLink({ FC_APP_API_URL: 'http://127.0.0.1:7890', FC_APP_API_KEY: 'kısa' }), null);
  assert.equal(appLink({ FC_APP_API_KEY: KEY }), null);
  assert.deepEqual(localFiles({ a: 'https://x.test/api/media/f/gifticon/u/a.png', b: ['/api/fx/g/a1.mp4?v=1'], c: 'https://r2.test/media/k?sig' }), {
    a: '/api/app/media/f/gifticon/u/a.png',
    b: ['/api/app/fx/g/a1.mp4?v=1'],
    c: 'https://r2.test/media/k?sig',
  });
});

test('hediye listesi: anahtar ve oturumdaki kişi uygulamaya gider; dosya adresleri bu sunucunun', async () => {
  const h = await loginAs('admin@test.local');
  const r = await call('GET', '/api/app/gifts', undefined, h);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.gifts[0].icon, '/api/app/media/f/gifticon/u1/x.png');
  assert.equal(r.json.gifts[0].video.url, '/api/app/fx/g/a1.mp4?v=abcdef012345');
  const last = seen.at(-1)!;
  assert.equal(last.key, KEY);
  assert.equal(last.user.email, 'admin@test.local');
  assert.equal(last.user.role, 'super_admin');
  assert.ok(Number.isSafeInteger(last.user.id));
  assert.equal((await call('GET', '/api/meta', undefined, h)).json.app_link, true);
});

test('yetki: finans ve operasyon yöneticisi evet, salt okunur hayır; oturumsuz hiç', async () => {
  assert.equal((await call('GET', '/api/app/gifts')).status, 401);
  for (const [role, email, status] of [
    ['operations_manager', 'ops@test.local', 200],
    ['finance_manager', 'fin@test.local', 200],
    ['read_only', 'ro@test.local', 403],
  ] as const) {
    env.as(role, email);
    assert.equal((await call('GET', '/api/app/gifts', undefined, await loginAs(email))).status, status, role);
  }
  const ro = await loginAs('ro@test.local');
  assert.equal((await call('POST', '/api/app/gifts/delete', { id: 'a1' }, ro)).status, 403);
  assert.equal((await call('GET', '/api/app/media/f/gifticon/u1/x.png', undefined, ro)).status, 403);
});

test('değişiklik uygulamaya aynen gider ve paneldeki denetim kaydına da yazılır; uygulamanın reddi aynen döner', async () => {
  const h = await loginAs('ops@test.local');
  const r = await call('POST', '/api/app/gifts/update', { id: 'a1', price: 5999 }, h);
  assert.equal(r.status, 200);
  assert.deepEqual(JSON.parse(seen.at(-1)!.body), { id: 'a1', price: 5999 });
  assert.equal(seen.at(-1)!.user.email, 'ops@test.local');
  const log = env.db.get("SELECT actor, after FROM audit_logs WHERE action = 'app.gifts.update' ORDER BY id DESC LIMIT 1")!;
  assert.match(log.actor, /ops@test\.local/);
  assert.deepEqual(JSON.parse(log.after).body, { id: 'a1', price: 5999 });
  refuse = { status: 400, error: 'Fiyat 1–1.000.000 jeton arasında bir tam sayı olmalı' };
  const no = await call('POST', '/api/app/gifts/update', { id: 'a1', price: 0 }, h);
  refuse = null;
  assert.equal(no.status, 400);
  assert.equal(no.json.error, 'Fiyat 1–1.000.000 jeton arasında bir tam sayı olmalı');
});

test('yükleme: dosya bu sunucudan depoya akar, boyutu ve türüyle; adresi kaydetmek için döner', async () => {
  const h = await loginAs('admin@test.local');
  const res = await fetch(`${base}/api/app/upload?kind=gifticon`, { method: 'POST', headers: { ...h, 'content-type': 'image/png' }, body: ICON });
  const j: any = await res.json();
  assert.equal(res.status, 200, JSON.stringify(j));
  assert.equal(j.url, `${appBase}/api/media/f/gifticon/u1/new`);
  const put = stored.get('gifticon-1')!;
  assert.deepEqual(put.body, ICON);
  assert.equal(put.type, 'image/png');
  assert.equal(put.length, String(ICON.length));
  assert.equal(put.chunked, false);
  assert.deepEqual(JSON.parse(seen.at(-1)!.body), { kind: 'gifticon', contentType: 'image/png', size: ICON.length });
  assert.equal((await fetch(`${base}/api/app/upload?kind=avatar`, { method: 'POST', headers: { ...h, 'content-type': 'image/png' }, body: ICON })).status, 400);
  assert.equal((await fetch(`${base}/api/app/upload?kind=gifticon`, { method: 'POST', headers: { 'content-type': 'image/png' }, body: ICON })).status, 401);
});

test('yavaş bağlantıdan büyük dosya: sunucunun süre sınırı yükleme sınırından kısa değil (5 dakikada kesilmez)', () => {
  // Node's own limit for a whole request is 5 minutes (408): a 261 MB SVGA from a home line takes longer, and the
  // browser answers a 408 by sending the file again from the start.
  const s = createApp(env.db, { dataDir, dbPath: ':memory:', cookieSecure: false, mfaOptional: true, appLink: null });
  assert.ok(s.requestTimeout >= UPLOAD_TIMEOUT_MS, `requestTimeout ${s.requestTimeout}`);
  // Slow headers are still cut off.
  assert.ok(s.headersTimeout > 0 && s.headersTimeout <= 60_000, `headersTimeout ${s.headersTimeout}`);
});

test('uygulamanın dosyaları bu sunucudan: tamamı ya da bir parçası', async () => {
  const h = await loginAs('admin@test.local');
  const whole = await fetch(`${base}/api/app/media/f/gifticon/u1/x.png`, { headers: h });
  assert.equal(whole.status, 200);
  assert.equal(whole.headers.get('content-type'), 'image/png');
  assert.deepEqual(Buffer.from(await whole.arrayBuffer()), ICON);
  const part = await fetch(`${base}/api/app/fx/g/a1.mp4?v=abcdef012345`, { headers: { ...h, range: 'bytes=0-99' } });
  assert.equal(part.status, 206);
  assert.equal((await part.arrayBuffer()).byteLength, 100);
});

test('anahtar kabul edilmezse ya da bağlantı yoksa sayfa nedenini söyler', async () => {
  const h = await loginAs('admin@test.local');
  const wrong = createApp(env.db, { dataDir, dbPath: ':memory:', cookieSecure: false, mfaOptional: true, appLink: { url: appBase, key: 'x'.repeat(64) } });
  await new Promise<void>((r) => wrong.listen(0, '127.0.0.1', r));
  const r = await call('GET', '/api/app/gifts', undefined, h, `http://127.0.0.1:${(wrong.address() as AddressInfo).port}`);
  wrong.close();
  assert.equal(r.status, 502);
  assert.match(r.json.error, /anahtarını kabul etmedi/);
  const off = await call('GET', '/api/app/gifts', undefined, h, baseOff);
  assert.equal(off.status, 503);
  assert.match(off.json.error, /FC_APP_API_URL/);
  assert.equal((await call('GET', '/api/meta', undefined, h, baseOff)).json.app_link, false);
});

test('para sayfaları: her biri kendi yetkisiyle; operasyon yöneticisi yalnız raporları okur; önizleme kayda geçmez', async () => {
  env.as('finance_manager', 'fin@test.local');
  env.as('operations_manager', 'ops@test.local');
  env.as('read_only', 'ro@test.local');
  const fin = await loginAs('fin@test.local');
  const ops = await loginAs('ops@test.local');
  const ro = await loginAs('ro@test.local');
  const reads = ['/api/app/withdrawals?status=all', '/api/app/withdrawals?status=paid&cursor=9&limit=50', '/api/app/withdrawals/summary?from=2026-12-01&to=2026-12-04', '/api/app/agency/payouts?status=ready', '/api/app/agency/settings', '/api/app/purchases?q=ab', '/api/app/wallet/audit?user=u1', '/api/app/live-settings', '/api/app/live-settings/history?limit=30', '/api/app/host-bonus?week=2026-11-16'];
  const reports = ['/api/app/alerts', '/api/app/finance-sync'];
  for (const p of [...reads, ...reports]) {
    const r = await call('GET', p, undefined, fin);
    assert.equal(r.status, 200, `${p}: ${JSON.stringify(r.json)}`);
    // The query goes on as it came: the app reads its own filters.
    assert.equal(r.json.path, `/api/admin${p.slice('/api/app'.length)}`);
    assert.equal(seen.at(-1)!.user.email, 'fin@test.local');
  }
  for (const p of reads) assert.equal((await call('GET', p, undefined, ops)).status, 403, `ops ${p}`);
  for (const p of reports) {
    assert.equal((await call('GET', p, undefined, ops)).status, 200, `ops ${p}`);
    assert.equal((await call('GET', p, undefined, ro)).status, 403, `ro ${p}`);
  }
  for (const [p, body] of [
    ['/api/app/withdrawals/start', { id: 3 }],
    ['/api/app/withdrawals/decide', { id: 3, approve: false, note: 'IBAN sahibinin adı tutmuyor' }],
    ['/api/app/agency/payouts/decide', { payoutId: 4, action: 'pay', paymentRef: 'DEKONT-1' }],
    ['/api/app/purchases/refund', { purchase: 5 }],
    ['/api/app/purchases/voided-sync', {}],
    ['/api/app/live-settings/rollback', { batch: 'b1', reason: 'Yanlış kur', baseV: 9 }],
    ['/api/app/host-bonus/pay', { week: '2026-11-16', reason: 'Bonus kapalı kalmıştı' }],
    ['/api/app/host-bonus/reverse', { id: 7, reason: 'Hileli hediye' }],
  ] as const) {
    assert.equal((await call('POST', p, body, ops)).status, 403, `ops ${p}`);
    const r = await call('POST', p, body, fin);
    assert.equal(r.status, 200, `${p}: ${JSON.stringify(r.json)}`);
    assert.deepEqual(JSON.parse(seen.at(-1)!.body), body);
    const action = `app${p.slice('/api/app'.length).replace(/\//g, '.')}`;
    const log = env.db.get('SELECT actor, after FROM audit_logs WHERE action = ? ORDER BY id DESC LIMIT 1', action);
    assert.ok(log, action);
    assert.match(log.actor, /fin@test\.local/);
    assert.deepEqual(JSON.parse(log.after).body, body);
  }
  // Canlı ayarlar: the preview goes to the app (it answers what would change) but is no change here.
  const rows = () => env.db.value<number>("SELECT count(*) FROM audit_logs WHERE action = 'app.live-settings'") ?? 0;
  const had = rows();
  const preview = { changes: { exchange_usd_try: 42.5 }, reason: 'Kur güncellemesi', baseV: 9, dryRun: true };
  assert.equal((await call('POST', '/api/app/live-settings', preview, fin)).status, 200);
  assert.deepEqual(JSON.parse(seen.at(-1)!.body), preview);
  assert.equal(rows(), had);
  assert.equal((await call('POST', '/api/app/live-settings', { ...preview, dryRun: false, confirm: true }, fin)).status, 200);
  assert.equal(rows(), had + 1);
  // Only the listed routes: anything else of the app's is not reachable from here; a listed one needs its permission.
  assert.equal((await call('GET', '/api/app/ledger', undefined, fin)).status, 404);
  assert.equal((await call('GET', '/api/app/sanctions/pending', undefined, fin)).status, 403);
  assert.equal((await call('GET', '/api/app/sanctions/evasion', undefined, fin)).status, 403, 'kaçak şüphesi yalnızca yaptırım yetkisiyle');
  assert.equal((await call('POST', '/api/app/withdrawals/decide', { id: 3, approve: true }, ro)).status, 403);
});

// Ajans ödemeleri (the app's agency-admin.mjs, Dec 2026): a banned owner's payout is refused with the app's code, which
// the page reads (details.app_code) to offer Yine de onayla; that goes to the app as it was sent (force and a note).
test('ajans ödemesi: banlı sahibin reddi uygulamanın koduyla döner; yine de onay force ve nedenle aynen gider', async () => {
  env.as('finance_manager', 'fin@test.local');
  const fin = await loginAs('fin@test.local');
  const msg = 'Bu ajansın sahibinin hesabı banlı (Dolandırıcılık, süresiz). Parayı gönderme; ödenecekse nedenini yazıp yine de onayla.';
  refuse = { status: 409, error: msg, extra: { code: 'account_banned', ban: { reason: 'Dolandırıcılık', until: null } } };
  const no = await call('POST', '/api/app/agency/payouts/decide', { payoutId: 4, action: 'approve' }, fin);
  refuse = null;
  assert.equal(no.status, 409);
  assert.deepEqual(no.json, { error: msg, code: 'app_error', details: { app_code: 'account_banned' } }, 'only the code, not the ban');
  // A refusal without a code is as it was.
  refuse = { status: 409, error: 'Talep onay beklemiyor' };
  const plain = await call('POST', '/api/app/agency/payouts/decide', { payoutId: 4, action: 'approve' }, fin);
  refuse = null;
  assert.deepEqual(plain.json, { error: 'Talep onay beklemiyor', code: 'app_error' });
  const body = { payoutId: 4, action: 'approve', force: true, note: 'Mahkeme kararıyla ödenecek' };
  assert.equal((await call('POST', '/api/app/agency/payouts/decide', body, fin)).status, 200);
  assert.deepEqual(JSON.parse(seen.at(-1)!.body), body);
  const log = env.db.get("SELECT after FROM audit_logs WHERE action = 'app.agency.payouts.decide' ORDER BY id DESC LIMIT 1")!;
  assert.deepEqual(JSON.parse(log.after).body, body);
});

test('operasyon sayfaları: operasyon yöneticisi evet, finans yöneticisi ve salt okunur hayır; duyuru görseli yüklenir', async () => {
  env.as('finance_manager', 'fin@test.local');
  env.as('operations_manager', 'ops@test.local');
  env.as('read_only', 'ro@test.local');
  const fin = await loginAs('fin@test.local');
  const ops = await loginAs('ops@test.local');
  const ro = await loginAs('ro@test.local');
  const reads = [
    '/api/app/users?q=Ay%C5%9Fe&offset=50',
    '/api/app/reports?status=open',
    '/api/app/rooms/background?room=r1',
    '/api/app/support?status=waiting',
    '/api/app/support/ticket?id=12',
    '/api/app/team',
    '/api/app/events?status=review&q=gala',
    '/api/app/events/categories',
    '/api/app/events/report?days=30',
    '/api/app/intro-screens',
    '/api/app/intro-screens/stats?days=7',
  ];
  for (const p of reads) {
    const r = await call('GET', p, undefined, ops);
    assert.equal(r.status, 200, `${p}: ${JSON.stringify(r.json)}`);
    assert.equal(r.json.path, `/api/admin${p.slice('/api/app'.length)}`);
    assert.equal((await call('GET', p, undefined, fin)).status, 403, `fin ${p}`);
    assert.equal((await call('GET', p, undefined, ro)).status, 403, `ro ${p}`);
  }
  for (const [p, body] of [
    ['/api/app/ban', { user: 'u1', days: 7, reason: 'spam' }],
    ['/api/app/users/room-level', { id: 'u1', level: 15 }],
    ['/api/app/users/delete', { id: 'u1' }],
    ['/api/app/referrals/revoke', { invitee: 'u1', reason: 'Sahte hesap' }],
    ['/api/app/reports/handle', { id: 4, status: 'actioned', banDays: 3 }],
    ['/api/app/rooms/cover/remove', { room: 'r1', reason: 'Kural ihlali' }],
    ['/api/app/support/reply', { id: '12', text: 'Merhaba, inceledik.', close: true }],
    ['/api/app/support/status', { id: '12', status: 'open' }],
    ['/api/app/team', { kind: 'update', title: 'Bakım', body: 'Gece 03.00' }],
    ['/api/app/team/remove', { id: '9' }],
    ['/api/app/events/review', { id: 5, approve: false, reason: 'Saat uygun değil' }],
    ['/api/app/events/remove', { id: 5, reason: 'Kural ihlali' }],
    ['/api/app/events/reward', { id: 5, sku: 'fr-neon', days: 7 }],
    ['/api/app/events/categories', { name: 'Gala', icon: 'sparkles', theme: 'sade', sort: 0, active: true }],
    ['/api/app/events/categories/remove', { id: 'gala' }],
    ['/api/app/intro-screens', { title: 'Hafta Sonu Şenliği', art: 'sahne', eventFrom: '2026-12-01', eventTo: '2026-12-26', seconds: 5, skipAfter: 0, perDay: 0, enabled: false }],
    ['/api/app/intro-screens/toggle', { id: '2', enabled: true }],
    ['/api/app/intro-screens/remove', { id: '2' }],
  ] as const) {
    assert.equal((await call('POST', p, body, fin)).status, 403, `fin ${p}`);
    const r = await call('POST', p, body, ops);
    assert.equal(r.status, 200, `${p}: ${JSON.stringify(r.json)}`);
    assert.deepEqual(JSON.parse(seen.at(-1)!.body), body);
    assert.equal(seen.at(-1)!.user.email, 'ops@test.local');
    const action = `app${p.slice('/api/app'.length).replace(/\//g, '.')}`;
    assert.ok(env.db.get('SELECT 1 FROM audit_logs WHERE action = ? ORDER BY id DESC LIMIT 1', action), action);
  }
  // A notice's picture: the operations manager uploads it; the finance manager may not.
  const up = (h: Record<string, string>) => fetch(`${base}/api/app/upload?kind=notice`, { method: 'POST', headers: { ...h, 'content-type': 'image/png' }, body: ICON });
  const u = await up(ops);
  assert.equal(u.status, 200);
  assert.equal(((await u.json()) as any).url, `${appBase}/api/media/f/notice/u1/new`);
  assert.deepEqual(stored.get('notice-1')?.body, ICON);
  assert.equal((await up(fin)).status, 403);
  // Açılış Ekranı's poster: the same team.
  const poster = (h: Record<string, string>) => fetch(`${base}/api/app/upload?kind=intro`, { method: 'POST', headers: { ...h, 'content-type': 'image/png' }, body: ICON });
  const pu = await poster(ops);
  assert.equal(pu.status, 200);
  assert.equal(((await pu.json()) as any).url, `${appBase}/api/media/f/intro/u1/new`);
  assert.equal((await poster(fin)).status, 403);
  for (const [method, path] of [['GET', '/api/admin/intro-screens'], ['POST', '/api/admin/intro-screens'], ['POST', '/api/admin/intro-screens/toggle'], ['POST', '/api/admin/intro-screens/remove'], ['GET', '/api/admin/intro-screens/stats']]) {
    assert.deepEqual(APP_ROUTES.find(([m, p]) => m === method && p === path)?.[2], 'app.notices', `${method} ${path}`);
  }
  // The app's pictures (a ticket's photo, a reported room's) open for the operations manager too.
  assert.equal((await fetch(`${base}/api/app/media/f/ticket/u1/x.png`, { headers: ops })).status, 200);
});

test('ajansın BD sorumlusu komisyon defteri yetkisiyle atanır (BD platformun parasını alır)', () => {
  assert.equal(APP_ROUTES.find(([m, p]) => m === 'POST' && p === '/api/admin/agency/bd')?.[2], 'app.agency_ledger');
  // The operations manager keeps the centre's staff pages, not the BD.
  assert.equal(APP_ROUTES.find(([m, p]) => m === 'POST' && p === '/api/admin/agency/ops-score')?.[2], 'app.agency_staff');
});

test('Destek yapay zekâsının harcaması destek yetkisiyle okunur', () => {
  assert.equal(APP_ROUTES.find(([m, p]) => m === 'GET' && p === '/api/admin/support/ai')?.[2], 'app.support');
});

test('Ajans merkezi: finans yöneticisi evet, operasyon yöneticisi ve salt okunur hayır; komisyon defteri ayrı yetki', async () => {
  env.as('finance_manager', 'fin@test.local');
  env.as('operations_manager', 'ops@test.local');
  env.as('read_only', 'ro@test.local');
  // A role made in this panel with the agency pages but not the ledger.
  env.db.run("INSERT INTO roles (key, name, scope, permissions) VALUES ('ajans_ekibi', 'Ajans ekibi', 'platform', '[\"app.agencies\"]') ON CONFLICT (key) DO NOTHING");
  env.as('ajans_ekibi', 'ajans@test.local');
  const fin = await loginAs('fin@test.local');
  const ops = await loginAs('ops@test.local');
  const ro = await loginAs('ro@test.local');
  const team = await loginAs('ajans@test.local');
  const reads = [
    '/api/app/agency/tree',
    '/api/app/agency/overview',
    '/api/app/agency/list?status=pending',
    '/api/app/agency/performance?runId=3',
    '/api/app/agency/transfers?status=pending',
    '/api/app/agency/audit?type=agency&result=ok',
    '/api/app/agency/report?from=2026-10-01T00%3A00%3A00%2B03%3A00&to=2026-11-01T00%3A00%3A00%2B03%3A00',
    '/api/app/agency/bd-report?bd=b1',
    '/api/app/agency/reclaims',
    '/api/app/agency/penalties?agency=a1',
    '/api/app/agency/penalty-types',
    '/api/app/agency/streamer-penalties?streamer=s1',
    '/api/app/agency/streamer-penalty-types',
    '/api/app/agency/moves',
    '/api/app/agency/transfers?status=all',
  ];
  for (const p of reads) {
    const r = await call('GET', p, undefined, fin);
    assert.equal(r.status, 200, `${p}: ${JSON.stringify(r.json)}`);
    assert.equal(r.json.path, `/api/admin${p.slice('/api/app'.length)}`);
    assert.equal((await call('GET', p, undefined, team)).status, 200, `team ${p}`);
    // The list also serves Ajans personeli's agency search, the operations manager's page; the rest is the centre's.
    assert.equal((await call('GET', p, undefined, ops)).status, p.startsWith('/api/app/agency/list') ? 200 : 403, `ops ${p}`);
    assert.equal((await call('GET', p, undefined, ro)).status, 403, `ro ${p}`);
  }
  // The network's rules serve Ajans ödemeleri and Ajans merkezi: either permission opens them.
  assert.equal((await call('GET', '/api/app/agency/settings', undefined, team)).status, 200);
  assert.equal((await call('GET', '/api/app/agency/settings', undefined, fin)).status, 200);
  assert.equal((await call('GET', '/api/app/agency/settings', undefined, ops)).status, 403);
  const logged = (p: string) => env.db.value<number>('SELECT count(*) FROM audit_logs WHERE action = ?', `app${p.slice('/api/app'.length).replace(/\//g, '.')}`) ?? 0;
  for (const [p, body] of [
    ['/api/app/agency/create', { name: 'Yıldız Ajans', country: 'Türkiye' }],
    ['/api/app/agency/decide', { id: 'a1', approve: false, note: 'Eksik bilgi' }],
    ['/api/app/agency/status', { id: 'a1', status: 'suspended', reason: 'İnceleme' }],
    ['/api/app/agency/rate', { id: 'a1', rate: 0.255, reason: 'Düzeltme', effectiveFrom: '2026-12-01T00:00:00+03:00' }],
    ['/api/app/agency/tier', { id: 'a2', tier: 'growing', reason: 'Performans' }],
    ['/api/app/agency/parent', { id: 'a2', parentId: null, reason: 'Yanlış kayıt' }],
    ['/api/app/agency/assign', { streamer: 'u1', agencyId: 'a1', reason: 'Merkez kararı' }],
    ['/api/app/agency/transfers/decide', { transferId: 7, approve: true, note: '', mode: 'free' }],
    ['/api/app/agency/performance/run', { dryRun: false, note: 'Elle' }],
  ] as const) {
    assert.equal((await call('POST', p, body, ops)).status, 403, `ops ${p}`);
    const before = logged(p);
    const r = await call('POST', p, body, team);
    assert.equal(r.status, 200, `${p}: ${JSON.stringify(r.json)}`);
    assert.deepEqual(JSON.parse(seen.at(-1)!.body), body);
    assert.equal(seen.at(-1)!.user.email, 'ajans@test.local');
    assert.equal(logged(p), before + 1, `${p} is in this panel's audit log`);
  }
  // Computing only: the simulator and a performance dry run go to the app but are no change here.
  for (const [p, body] of [
    ['/api/app/agency/simulate', { base: 100000, agencyId: 'a1' }],
    ['/api/app/agency/performance/run', { dryRun: true }],
  ] as const) {
    const before = logged(p);
    assert.equal((await call('POST', p, body, fin)).status, 200, p);
    assert.deepEqual(JSON.parse(seen.at(-1)!.body), body);
    assert.equal(logged(p), before, `${p} is not logged`);
  }
  // The ledger and the rules: the finance manager, not the agency team.
  for (const [p, body] of [
    ['/api/app/agency/commissions/run', {}],
    ['/api/app/agency/income', { streamer: 'u1', type: 'bonus', diamonds: 5000, ref: 'fc-test-income-1' }],
    ['/api/app/agency/commissions/reverse', { commissionId: 12, reason: 'Hatalı gelir' }],
    ['/api/app/agency/reclaim', { streamer: 'u1', agencyId: 'a1', since: '2026-12-01T00:00:00+03:00', reason: 'Kanıtlı çoklu hesap', ref: 'fc-test-reclaim-1' }],
    ['/api/app/agency/penalty', { agencyId: 'a1', typeId: 1, diamonds: 5000, reason: 'Yayıncı ayartma kanıtlandı', ref: 'fc-test-penalty-1' }],
    ['/api/app/agency/penalty/cancel', { id: 3, reason: 'İtiraz haklı' }],
    ['/api/app/agency/penalty-types', { name: 'Yeni tür', diamonds: 1000, points: 5, active: true, sort: 7 }],
    ['/api/app/agency/streamer-penalty', { streamer: 'u1', typeId: 1, diamonds: 800, reason: 'Kanıtlı çoklu hesap', ref: 'fc-test-spenalty-1' }],
    ['/api/app/agency/streamer-penalty/cancel', { id: 4, reason: 'İtiraz haklı' }],
    ['/api/app/agency/streamer-penalty-types', { name: 'Yeni tür', diamonds: 500, active: true, sort: 7 }],
    ['/api/app/agency/adjust', { agencyId: 'a1', amount: -250.5, reason: 'Fazla ödeme', ref: 'fc-test-adjust-1' }],
    ['/api/app/agency/periods/close', { period: '2026-10' }],
    ['/api/app/agency/settings', { key: 'pool_cap', value: 0.4, reason: 'Aynı kalsın' }],
  ] as const) {
    assert.equal((await call('POST', p, body, team)).status, 403, `team ${p}`);
    assert.equal((await call('POST', p, body, ops)).status, 403, `ops ${p}`);
    const before = logged(p);
    const r = await call('POST', p, body, fin);
    assert.equal(r.status, 200, `${p}: ${JSON.stringify(r.json)}`);
    assert.deepEqual(JSON.parse(seen.at(-1)!.body), body);
    assert.equal(logged(p), before + 1, `${p} is in this panel's audit log`);
  }
  // The centre's staff roles and background jobs: their own permission (the operations manager's), not finance's.
  assert.equal((await call('GET', '/api/app/agency/roles', undefined, fin)).status, 403);
  assert.equal((await call('POST', '/api/app/agency/jobs/run', {}, fin)).status, 403);
});

test('Yönetim\'in kalanı: yaptırımlar, ajans personeli, mağaza eşyaları, Jeton Noktası; her biri kendi yetkisiyle', async () => {
  env.as('finance_manager', 'fin@test.local');
  env.as('operations_manager', 'ops@test.local');
  env.as('moderator', 'mod@test.local');
  env.as('read_only', 'ro@test.local');
  const [fin, ops, mod, ro] = await Promise.all(['fin@test.local', 'ops@test.local', 'mod@test.local', 'ro@test.local'].map(loginAs));
  const get = async (p: string, who: Record<string, string>) => (await call('GET', p, undefined, who)).status;
  const post = async (p: string, body: unknown, who: Record<string, string>) => (await call('POST', p, body, who)).status;
  // A moderator: the sanctions with a moderator's permissions and support, nothing else.
  for (const p of ['/api/app/sanctions/meta', '/api/app/sanctions/search?q=Ayşe', '/api/app/sanctions/pending', '/api/app/sanctions/evasion', '/api/app/appeals?status=open', '/api/app/support']) assert.equal(await get(p, mod), 200, `mod ${p}`);
  assert.equal(await post('/api/app/sanctions', { user: 'u', type: 'mute_global_text', minutes: 60, reason: 'spam', description: 'Spam' }, mod), 200);
  assert.deepEqual(seen.at(-1)!.user.perms, ['app.sanctions', 'app.support'], 'uygulama yaptırım yetkisini buradan çıkarır');
  for (const [p, b] of [['/api/app/sanctions/approve', { id: 1, approve: true, note: 'Onay' }], ['/api/app/sanction-policies', { reason: 'spam', steps: [] }], ['/api/app/devices/risk', { device: 1, status: 'normal' }], ['/api/app/sanction-permissions', { user: 'u', permission: 'sanction.ban', grant: true }]] as const)
    assert.equal(await post(p, b, mod), 403, `mod ${p}`);
  for (const p of ['/api/app/users', '/api/app/withdrawals', '/api/app/agency/staff', '/api/app/economy/reviews']) assert.equal(await get(p, mod), 403, `mod ${p}`);
  // The operations manager: every sanction, the agency centre's staff, a person's shop items; not Jeton Noktası.
  for (const p of ['/api/app/sanction-permissions?user=u', '/api/app/agency/roles', '/api/app/agency/staff', '/api/app/agency/appeals?status=open', '/api/app/economy/user?id=u', '/api/app/economy/reviews'])
    assert.equal(await get(p, ops), 200, `ops ${p}`);
  // Giving a person the centre's powers or making a centre role: the Süper yönetici's alone (app.agency_roles).
  assert.equal(await post('/api/app/agency/staff/set', { user: 'u', roleId: 2 }, ops), 403);
  assert.equal(await post('/api/app/agency/roles', { name: 'Merkez', scope: 'platform', permissions: [] }, ops), 403);
  for (const [p, b] of [
    ['/api/app/sanctions/approve', { id: 1, approve: true, note: 'Kanıt yeterli' }],
    ['/api/app/agency/staff/remove', { user: 'u' }],
    ['/api/app/agency/ops-score', { agencyId: 'a', score: 80, reason: 'Aylık değerlendirme' }],
    ['/api/app/economy/grant', { userId: 'u', sku: 'fr-neon', days: 7, reason: 'Telafi', ref: 'r1234567' }],
  ] as const) {
    assert.equal(await post(p, b, ops), 200, `ops ${p}`);
    assert.deepEqual(JSON.parse(seen.at(-1)!.body), b);
  }
  assert.ok(seen.at(-1)!.user.perms.includes('app.sanctions_full'));
  assert.equal(await post('/api/app/jeton/wholesale', { bank: 'b', coins: 1000, paymentRef: 'DEKONT-1', ref: 'r7654321' }, ops), 403);
  // The finance manager: Jeton Noktası accounts; making coins and loading them to people is the Süper yönetici's
  // alone (app.jeton_load, the owners' call); no sanctions, no staff.
  assert.equal(await post('/api/app/jeton/bank', { user: 'b', enabled: true }, fin), 200);
  assert.equal(await post('/api/app/jeton/wholesale', { bank: 'b', coins: 1000, paymentRef: 'DEKONT-1', ref: 'r7654321' }, fin), 403);
  assert.equal(await post('/api/app/jeton/load', { bank: 'b', to: 'u', coins: 1000, valueTl: 50, ref: 'r7654322' }, fin), 403);
  assert.equal(await post('/api/app/jeton/reverse', { transfer: 1 }, fin), 403);
  assert.equal(await get('/api/app/jeton/loads', fin), 403);
  assert.equal(await post('/api/app/jeton/wholesale/reverse', { transfer: 1, reason: 'Yanlış' }, fin), 403);
  // The Jeton Noktası figures: read-only, for whoever has the Jeton Noktası page; the period goes to the app as given.
  assert.equal(await get('/api/app/jeton/summary?from=2026-12-01&to=2026-12-04', fin), 200);
  assert.equal(seen.at(-1)!.path, '/api/admin/jeton/summary?from=2026-12-01&to=2026-12-04');
  for (const p of ['/api/app/sanctions/meta', '/api/app/agency/staff']) assert.equal(await get(p, fin), 403, `fin ${p}`);
  // Read only: none of it.
  for (const p of ['/api/app/sanctions/meta', '/api/app/agency/roles', '/api/app/economy/reviews', '/api/app/jeton/summary']) assert.equal(await get(p, ro), 403, `ro ${p}`);
});

test('kişinin ID’si: hesap alanı olan her sayfanın yetkisiyle uygulamada aranır (moderatör de); salt okunur hayır', async () => {
  env.as('finance_manager', 'fin@test.local');
  env.as('operations_manager', 'ops@test.local');
  env.as('moderator', 'mod@test.local');
  env.as('read_only', 'ro@test.local');
  const [fin, ops, mod, ro] = await Promise.all(['fin@test.local', 'ops@test.local', 'mod@test.local', 'ro@test.local'].map(loginAs));
  for (const who of [fin, ops, mod]) {
    const r = await call('GET', '/api/app/lookup?no=10482930', undefined, who);
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.equal(seen.at(-1)!.path, '/api/admin/lookup?no=10482930', 'uygulamanın yolu, numara olduğu gibi');
  }
  assert.equal((await call('GET', '/api/app/lookup?no=10482930', undefined, ro)).status, 403);
});

test('bağlantıdan dosya: uygulama indirir; kaydedilecek adres olduğu gibi, önizlemesi bu sunucudan; yetki, denetim, ret', async () => {
  env.as('operations_manager', 'ops@test.local');
  env.as('read_only', 'ro@test.local');
  const ops = await loginAs('ops@test.local');
  const body = { slot: 'icon', url: 'https://alanadi.com/hediyeler/yuzuk.png' };
  const r = await call('POST', '/api/app/gifts/fetch', body, ops);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  // Saved as the app gave it (it reads its own address back); shown through this server.
  assert.equal(r.json.url, `${appBase}/api/media/f/gifticon/u1/linked.png`);
  assert.equal(r.json.preview, '/api/app/media/f/gifticon/u1/linked.png');
  assert.equal(r.json.link, body.url);
  assert.equal(seen.at(-1)!.path, '/api/admin/gifts/fetch');
  assert.deepEqual(JSON.parse(seen.at(-1)!.body), body);
  assert.equal(seen.at(-1)!.user.email, 'ops@test.local');
  const log = env.db.get("SELECT actor, after FROM audit_logs WHERE action = 'app.gifts.fetch' ORDER BY id DESC LIMIT 1")!;
  assert.match(log.actor, /ops@test\.local/);
  assert.deepEqual(JSON.parse(log.after).body, body);
  assert.equal((await call('POST', '/api/app/gifts/fetch', body, await loginAs('ro@test.local'))).status, 403);
  assert.equal((await call('POST', '/api/app/gifts/fetch', body)).status, 401);
  // The app's refusal (a share page instead of the file) comes back in its words.
  refuse = { status: 400, error: 'Bu bağlantı dosyanın kendisini değil bir web sayfasını açıyor' };
  const no = await call('POST', '/api/app/gifts/fetch', { slot: 'video', url: 'https://drive.google.com/file/d/1/view' }, ops);
  refuse = null;
  assert.equal(no.status, 400);
  assert.match(no.json.error, /web sayfasını/);
});

test('Şanslı hediye ayarı (11 Ara 2026 geri geldi): paketler, ikon ve video, bağlantıdan dosya kendi yetkisiyle; dosyaları bu sunucudan; uygulamanın reddi aynen', async () => {
  env.as('finance_manager', 'fin@test.local');
  env.as('operations_manager', 'ops@test.local');
  // A role made in this panel with Şanslı hediye ayarı alone: its uploads and its packages' files open with it.
  env.db.run("INSERT INTO roles (key, name, scope, permissions) VALUES ('sansli', 'Şanslı ekibi', 'platform', '[\"app.lucky\"]') ON CONFLICT (key) DO NOTHING");
  env.as('sansli', 'sansli@test.local');
  const fin = await loginAs('fin@test.local');
  const ops = await loginAs('ops@test.local');
  const team = await loginAs('sansli@test.local');
  // The packages with each one's art: the app's file addresses as this server's (icon, video, a refused one's preview,
  // the app's own picture).
  const r = await call('GET', '/api/app/lucky', undefined, team);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.art[0].icon, '/api/app/media/f/gifticon/u1/yonca.png');
  assert.equal(r.json.art[0].video.url, '/api/app/fx/l/lk1.mp4?v=0123456789ab');
  assert.equal(r.json.art[0].job.preview, '/api/app/media/f/giftsource/u1/onizleme.mp4');
  assert.equal(r.json.art[0].original.icon, '/api/app/fx/art/gifts/lk1.webp');
  assert.equal(r.json.artLimits.iconMinPx, 128);
  assert.equal((await call('GET', '/api/app/lucky', undefined, ops)).status, 403);
  // A new package (the whole settings with it), its icon and video, taking them off: each as sent, each in the log.
  const tiers = [{ mult: 0, weight: 84_500 }, { mult: 2, weight: 15_000 }, { mult: 1000, weight: 500 }];
  for (const [path, body] of [
    ['/api/app/lucky/config', { config: { gifts: [{ id: 'lk5', name: 'Altın Yonca', emoji: '☘️', price: 250, enabled: false, tiers }], dailyPayoutLimit: 20_000_000, announceFrom: 50, sharePct: 10 }, version: 3 }],
    ['/api/app/lucky/art', { id: 'lk5', icon: `${appBase}/api/media/f/gifticon/u1/new`, iconLink: null, video: { url: `${appBase}/api/media/f/giftsource/u1/new`, kind: 'source', fill: 0.6 }, videoLink: null }],
    ['/api/app/lucky/art', { id: 'lk5', video: null }],
    ['/api/app/lucky/art/remove', { id: 'lk5' }],
  ] as const) {
    for (const h of [team, fin]) {
      const out = await call('POST', path, body, h);
      assert.equal(out.status, 200, `${path}: ${JSON.stringify(out.json)}`);
      assert.equal(seen.at(-1)!.path, path.replace('/api/app/', '/api/admin/'));
      assert.deepEqual(JSON.parse(seen.at(-1)!.body), body);
    }
    assert.equal((await call('POST', path, body, ops)).status, 403, `ops ${path}`);
    const log = env.db.get('SELECT actor, after FROM audit_logs WHERE action = ? ORDER BY id DESC LIMIT 1', `app${path.slice('/api/app'.length).replace(/\//g, '.')}`);
    assert.ok(log, path);
    assert.match(log.actor, /fin@test\.local/);
    assert.deepEqual(JSON.parse(log.after).body, body);
  }
  // A file from a link: the app downloads it as a gift's; the address to save as it gave it, its preview through here.
  const link = { slot: 'video', url: 'https://alanadi.com/sansli/yonca.svga' };
  const got = await call('POST', '/api/app/lucky/fetch', link, team);
  assert.equal(got.status, 200, JSON.stringify(got.json));
  assert.equal(got.json.url, `${appBase}/api/media/f/giftsource/u1/linked.svga`);
  assert.equal(got.json.preview, '/api/app/media/f/giftsource/u1/linked.svga');
  assert.equal(got.json.svga, true);
  assert.equal(seen.at(-1)!.path, '/api/admin/lucky/fetch');
  assert.deepEqual(JSON.parse(seen.at(-1)!.body), link);
  assert.ok(env.db.get("SELECT 1 FROM audit_logs WHERE action = 'app.lucky.fetch'"));
  assert.equal((await call('POST', '/api/app/lucky/fetch', link, ops)).status, 403);
  // Uploads as a gift's: the icon, a ready video and a source; the files open for the page (the package's video too).
  for (const [kind, type] of [['gifticon', 'image/png'], ['giftvideo', 'video/mp4'], ['giftsource', 'application/x-svga']]) {
    const up = await fetch(`${base}/api/app/upload?kind=${kind}`, { method: 'POST', headers: { ...team, 'content-type': type }, body: ICON });
    assert.equal(up.status, 200, kind);
    assert.deepEqual(JSON.parse(seen.at(-1)!.body), { kind, contentType: type, size: ICON.length });
  }
  assert.equal((await fetch(`${base}/api/app/upload?kind=shopframe`, { method: 'POST', headers: { ...team, 'content-type': 'image/png' }, body: ICON })).status, 403);
  assert.equal((await fetch(`${base}/api/app/fx/l/lk1.mp4?v=0123456789ab`, { headers: { ...team, range: 'bytes=0-9' } })).status, 206);
  assert.equal((await fetch(`${base}/api/app/media/f/gifticon/u1/yonca.png`, { headers: team })).status, 200);
  // The app's refusals in its words: odds that don't add up, two packages with one name, an unsaved package's art.
  for (const [path, body, error] of [
    ['/api/app/lucky/config', { config: { gifts: [] }, version: 3 }, 'Altın Yonca: olasılıkların toplamı %99,5; %100 olmalı'],
    ['/api/app/lucky/config', { config: { gifts: [] }, version: 3 }, '“Altın Yonca” adında iki paket var; her paketin adı ayrı olmalı'],
    ['/api/app/lucky/art', { id: 'lk9', icon: 'x' }, 'Şanslı paket bulunamadı: önce paketi Şanslı hediye ayarında kaydet'],
  ] as const) {
    refuse = { status: error.includes('bulunamadı') ? 404 : 400, error };
    const no = await call('POST', path, body, team);
    refuse = null;
    assert.equal(no.status, error.includes('bulunamadı') ? 404 : 400);
    assert.equal(no.json.error, error);
  }
  refuse = { status: 409, error: 'Ayarlar bu arada değişti; yenileyip tekrar dene' };
  const stale = await call('POST', '/api/app/lucky/config', { config: { gifts: [] }, version: 1 }, team);
  refuse = null;
  assert.equal(stale.status, 409);
});

test('Hediyeler: uygulamanın kendi hediyeleri listede istenir, orijinale dönme uygulamaya aynen gider', async () => {
  env.as('operations_manager', 'ops@test.local');
  const ops = await loginAs('ops@test.local');
  assert.equal((await call('GET', '/api/app/gifts?builtin=1', undefined, ops)).status, 200);
  assert.equal(seen.at(-1)!.path, '/api/admin/gifts?builtin=1');
  const r = await call('POST', '/api/app/gifts/reset', { id: 'g6', fields: ['price'] }, ops);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(seen.at(-1)!.path, '/api/admin/gifts/reset');
  assert.deepEqual(JSON.parse(seen.at(-1)!.body), { id: 'g6', fields: ['price'] });
  assert.ok(env.db.get("SELECT 1 FROM audit_logs WHERE action = 'app.gifts.reset'"));
  env.as('read_only', 'ro@test.local');
  assert.equal((await call('POST', '/api/app/gifts/reset', { id: 'g6' }, await loginAs('ro@test.local'))).status, 403);
});

test('Hediyeler: Global hediye ve Profil izi uygulamaya aynen gider, en düşük fiyat listede gelir; reddi uygulamanın cümlesiyle', async () => {
  env.as('operations_manager', 'ops@test.local');
  const ops = await loginAs('ops@test.local');
  // The box and the mark round-trip: the page sends them as the app takes them; the app's answer comes back as it is.
  const tick = { id: 'a1', global: true, mark: null };
  const r = await call('POST', '/api/app/gifts/update', tick, ops);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(seen.at(-1)!.path, '/api/admin/gifts/update');
  assert.deepEqual(JSON.parse(seen.at(-1)!.body), tick);
  assert.equal(r.json.gift.global, true);
  const mark = { id: 'k1', mark: { role: 'leave', kind: 'kaka', hours: 12 } };
  assert.equal((await call('POST', '/api/app/gifts/update', mark, ops)).status, 200);
  assert.deepEqual(JSON.parse(seen.at(-1)!.body), mark);
  const create = { name: 'Uzay Gemisi', price: 300_000, cat: 'hot', icon: 'x', global: true, mark: null };
  assert.equal((await call('POST', '/api/app/gifts', create, ops)).status, 200);
  assert.deepEqual(JSON.parse(seen.at(-1)!.body), create);
  assert.equal((await call('POST', '/api/app/gifts/reset', { id: 'g6', fields: ['global', 'mark'] }, ops)).status, 200);
  assert.deepEqual(JSON.parse(seen.at(-1)!.body), { id: 'g6', fields: ['global', 'mark'] });
  const log = env.db.get("SELECT after FROM audit_logs WHERE action = 'app.gifts.update' ORDER BY id DESC LIMIT 1")!;
  assert.deepEqual(JSON.parse(log.after).body, mark);
  // Below the minimum: the app refuses in its words, shown as they are.
  refuse = { status: 400, error: 'Global hediye en az 300.000 jeton olmalı (bu 100.000 jeton)' };
  const low = await call('POST', '/api/app/gifts/update', { id: 'a1', global: true }, ops);
  refuse = { status: 400, error: 'Su izi temizlediği için onu bırakan hediyelerden pahalı olmalı: Kaka 99 jeton, bu 50 jeton.' };
  const cheap = await call('POST', '/api/app/gifts/update', { id: 'k2', price: 50 }, ops);
  refuse = null;
  assert.equal(low.status, 400);
  assert.equal(low.json.error, 'Global hediye en az 300.000 jeton olmalı (bu 100.000 jeton)');
  assert.equal(cheap.status, 400);
  assert.match(cheap.json.error, /pahalı olmalı/);
});

test('Profil izleri: Kullanıcılar yetkisiyle görülür ve kaldırılır; kaldırma denetim kaydına yazılır', async () => {
  env.as('operations_manager', 'ops@test.local');
  env.as('finance_manager', 'fin@test.local');
  env.as('read_only', 'ro@test.local');
  const ops = await loginAs('ops@test.local');
  const fin = await loginAs('fin@test.local');
  const ro = await loginAs('ro@test.local');
  const user = '6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b';
  const r = await call('GET', `/api/app/marks?user=${user}`, undefined, ops);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.path, `/api/admin/marks?user=${user}`);
  for (const body of [{ user, reason: 'Şikâyet: hakaret' }, { user, kind: 'kaka' }]) {
    const out = await call('POST', '/api/app/marks/clear', body, ops);
    assert.equal(out.status, 200, JSON.stringify(out.json));
    assert.equal(seen.at(-1)!.path, '/api/admin/marks/clear');
    assert.deepEqual(JSON.parse(seen.at(-1)!.body), body);
    assert.equal(seen.at(-1)!.user.email, 'ops@test.local');
    const log = env.db.get("SELECT actor, after FROM audit_logs WHERE action = 'app.marks.clear' ORDER BY id DESC LIMIT 1")!;
    assert.match(log.actor, /ops@test\.local/);
    assert.deepEqual(JSON.parse(log.after).body, body);
  }
  for (const h of [fin, ro]) {
    assert.equal((await call('GET', `/api/app/marks?user=${user}`, undefined, h)).status, 403);
    assert.equal((await call('POST', '/api/app/marks/clear', { user }, h)).status, 403);
  }
  refuse = { status: 400, error: 'Geçersiz iz türü' };
  const no = await call('POST', '/api/app/marks/clear', { user, kind: 'KAKA!' }, ops);
  refuse = null;
  assert.equal(no.status, 400);
  assert.equal(no.json.error, 'Geçersiz iz türü');
});

// Aileler (the app's family-admin.mjs, Aile Faz 1): the list, overview, a family, naming its leader and the count with
// Kullanıcılar's permission; its status and rewriting what it wrote with Şikâyetler's (moderation).
test('Aileler: liste, genel bakış, ayrıntı, reis atama ve sayım Kullanıcılar yetkisiyle; durum ve içerik düzeltme Şikâyetler yetkisiyle', async () => {
  env.as('operations_manager', 'ops@test.local');
  env.as('finance_manager', 'fin@test.local');
  env.as('read_only', 'ro@test.local');
  // Roles made in this panel: Kullanıcılar without Şikâyetler, and Şikâyetler alone.
  env.db.run("INSERT INTO roles (key, name, scope, permissions) VALUES ('aile_ekibi', 'Aile ekibi', 'platform', '[\"app.users\"]') ON CONFLICT (key) DO NOTHING");
  env.db.run("INSERT INTO roles (key, name, scope, permissions) VALUES ('sikayet_ekibi', 'Şikâyet ekibi', 'platform', '[\"app.complaints\"]') ON CONFLICT (key) DO NOTHING");
  env.as('aile_ekibi', 'aile@test.local');
  env.as('sikayet_ekibi', 'sikayet@test.local');
  const [ops, fin, ro, users, complaints] = await Promise.all(['ops@test.local', 'fin@test.local', 'ro@test.local', 'aile@test.local', 'sikayet@test.local'].map(loginAs));
  const reads = ['/api/app/families?q=Kartal&status=restricted&issue=1&offset=100', '/api/app/families/overview', '/api/app/families/detail?id=12'];
  for (const p of reads) {
    for (const h of [ops, users]) {
      const r = await call('GET', p, undefined, h);
      assert.equal(r.status, 200, `${p}: ${JSON.stringify(r.json)}`);
      assert.equal(r.json.path, `/api/admin${p.slice('/api/app'.length)}`, 'sorgu uygulamaya olduğu gibi gider');
    }
    for (const h of [fin, ro, complaints]) assert.equal((await call('GET', p, undefined, h)).status, 403, p);
  }
  const usersWrites = [
    ['/api/app/families/leader', { id: '12', user: '10482930' }],
    ['/api/app/families/recount', {}],
  ] as const;
  const moderation = [
    ['/api/app/families/status', { id: '12', status: 'suspended', reason: 'Duyuruda küfür', until: '2026-12-01T09:00:00.000Z' }],
    ['/api/app/families/status', { id: '12', status: 'active' }],
    ['/api/app/families/edit', { id: '12', field: 'announcement', value: '' }],
    ['/api/app/families/edit', { id: '12', field: 'cover' }],
  ] as const;
  const write = async (p: string, body: unknown, h: Record<string, string>, who: string) => {
    const r = await call('POST', p, body, h);
    assert.equal(r.status, 200, `${p}: ${JSON.stringify(r.json)}`);
    assert.equal(seen.at(-1)!.path, `/api/admin${p.slice('/api/app'.length)}`);
    assert.deepEqual(JSON.parse(seen.at(-1)!.body), body);
    assert.equal(seen.at(-1)!.user.email, who);
    const log = env.db.get('SELECT actor, after FROM audit_logs WHERE action = ? ORDER BY id DESC LIMIT 1', `app${p.slice('/api/app'.length).replace(/\//g, '.')}`)!;
    assert.ok(log.actor.includes(who), p);
    assert.deepEqual(JSON.parse(log.after).body, body);
  };
  for (const [p, body] of usersWrites) {
    await write(p, body, ops, 'ops@test.local');
    await write(p, body, users, 'aile@test.local');
    for (const h of [fin, ro, complaints]) assert.equal((await call('POST', p, body, h)).status, 403, p);
  }
  // Aile oluştur: Aileler (Kullanıcılar) and Ajanslar › Aile oluştur (Ajans merkezi, here the finance manager).
  {
    const p = '/api/app/families/create';
    const body = { name: 'Kartallar', founder: '6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b' };
    await write(p, body, ops, 'ops@test.local');
    await write(p, body, users, 'aile@test.local');
    await write(p, body, fin, 'fin@test.local');
    for (const h of [ro, complaints]) assert.equal((await call('POST', p, body, h)).status, 403, p);
  }
  for (const [p, body] of moderation) {
    await write(p, body, ops, 'ops@test.local');
    await write(p, body, complaints, 'sikayet@test.local');
    for (const h of [fin, ro, users]) assert.equal((await call('POST', p, body, h)).status, 403, p);
  }
  // The app's refusal comes back with its own sentence.
  refuse = { status: 404, error: 'Ayşe bu ailede değil' };
  const no = await call('POST', '/api/app/families/leader', { id: '12', user: '10482930' }, users);
  refuse = null;
  assert.equal(no.status, 404);
  assert.equal(no.json.error, 'Ayşe bu ailede değil');
});

// Aile Faz 2: a family's chat (deleted lines too) and a line deleted with a reason are moderation: Şikâyetler's staff,
// not Kullanıcılar' who see the family's window.
test('Aile sohbeti: okuma ve gerekçeli silme Şikâyetler yetkisiyle; fotoğraf bu sunucudan açılır; silme denetim kaydına yazılır; ret cümlesi aynen', async () => {
  for (const [method, path] of [['GET', '/api/admin/families/chat'], ['POST', '/api/admin/families/chat/delete']]) {
    assert.deepEqual(APP_ROUTES.find(([m, p]) => m === method && p === path)?.[2], 'app.complaints', `${method} ${path}`);
  }
  env.as('operations_manager', 'ops@test.local');
  env.as('finance_manager', 'fin@test.local');
  env.as('read_only', 'ro@test.local');
  env.db.run("INSERT INTO roles (key, name, scope, permissions) VALUES ('aile_ekibi', 'Aile ekibi', 'platform', '[\"app.users\"]') ON CONFLICT (key) DO NOTHING");
  env.db.run("INSERT INTO roles (key, name, scope, permissions) VALUES ('sikayet_ekibi', 'Şikâyet ekibi', 'platform', '[\"app.complaints\"]') ON CONFLICT (key) DO NOTHING");
  env.as('aile_ekibi', 'aile@test.local');
  env.as('sikayet_ekibi', 'sikayet@test.local');
  const [ops, fin, ro, users, complaints] = await Promise.all(['ops@test.local', 'fin@test.local', 'ro@test.local', 'aile@test.local', 'sikayet@test.local'].map(loginAs));

  for (const p of ['/api/app/families/chat?id=12', '/api/app/families/chat?id=12&before=4051']) {
    for (const h of [ops, complaints]) {
      const r = await call('GET', p, undefined, h);
      assert.equal(r.status, 200, `${p}: ${JSON.stringify(r.json)}`);
      assert.equal(r.json.path, `/api/admin${p.slice('/api/app'.length)}`, 'sorgu uygulamaya olduğu gibi gider');
      assert.equal(r.json.more, true);
      // The photo at this server's address; the deleted line with who deleted it, by 8-digit ID.
      assert.equal(r.json.messages[0].media.url, '/api/app/media/f/familychat/u1/foto.jpg');
      assert.deepEqual(r.json.messages[1].deleted, { at: '2026-11-29T14:01:00.000Z', by: { name: 'Mehmet', no: '10057925' } });
    }
    for (const h of [fin, ro, users]) assert.equal((await call('GET', p, undefined, h)).status, 403, p);
  }
  // Şikâyetler's staff open the chat's photo through this server.
  assert.equal((await call('GET', '/api/app/media/f/familychat/u1/foto.jpg', undefined, complaints)).status, 200);

  const body = { id: '12', message: '41', reason: 'Uygunsuz fotoğraf' };
  for (const [h, who] of [[ops, 'ops@test.local'], [complaints, 'sikayet@test.local']] as const) {
    const r = await call('POST', '/api/app/families/chat/delete', body, h);
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.equal(seen.at(-1)!.path, '/api/admin/families/chat/delete');
    assert.deepEqual(JSON.parse(seen.at(-1)!.body), body);
    assert.equal(seen.at(-1)!.user.email, who);
    const log = env.db.get('SELECT actor, after FROM audit_logs WHERE action = ? ORDER BY id DESC LIMIT 1', 'app.families.chat.delete')!;
    assert.ok(log.actor.includes(who));
    assert.deepEqual(JSON.parse(log.after).body, body);
  }
  for (const h of [fin, ro, users]) assert.equal((await call('POST', '/api/app/families/chat/delete', body, h)).status, 403);

  // The app's refusals come back with its own sentence.
  for (const [status, error] of [[404, 'Bu mesaj yok'], [409, 'Bu mesaj zaten silinmiş']] as const) {
    refuse = { status, error };
    const no = await call('POST', '/api/app/families/chat/delete', body, complaints);
    refuse = null;
    assert.equal(no.status, status);
    assert.equal(no.json.error, error);
  }
});

// Aile Faz 3: a family's points (its movements, a correction, a movement taken back) and Görev merkezi's tasks are the
// family programme's own running: the page's staff (Kullanıcılar), as naming a leader; not Şikâyetler' alone.
test('Aile puanları ve görevler: okuma, düzeltme, geri alma, görev ekleme ve değiştirme Kullanıcılar yetkisiyle; yazmalar denetim kaydında; ret cümlesi aynen', async () => {
  for (const [method, path] of [
    ['GET', '/api/admin/families/score'],
    ['POST', '/api/admin/families/score'],
    ['POST', '/api/admin/families/score/reverse'],
    ['GET', '/api/admin/families/tasks'],
    ['POST', '/api/admin/families/tasks'],
  ]) {
    assert.deepEqual(APP_ROUTES.find(([m, p]) => m === method && p === path)?.[2], 'app.users', `${method} ${path}`);
  }
  env.as('operations_manager', 'ops@test.local');
  env.as('finance_manager', 'fin@test.local');
  env.as('read_only', 'ro@test.local');
  env.db.run("INSERT INTO roles (key, name, scope, permissions) VALUES ('aile_ekibi', 'Aile ekibi', 'platform', '[\"app.users\"]') ON CONFLICT (key) DO NOTHING");
  env.db.run("INSERT INTO roles (key, name, scope, permissions) VALUES ('sikayet_ekibi', 'Şikâyet ekibi', 'platform', '[\"app.complaints\"]') ON CONFLICT (key) DO NOTHING");
  env.as('aile_ekibi', 'aile@test.local');
  env.as('sikayet_ekibi', 'sikayet@test.local');
  const [ops, fin, ro, users, complaints] = await Promise.all(['ops@test.local', 'fin@test.local', 'ro@test.local', 'aile@test.local', 'sikayet@test.local'].map(loginAs));

  for (const p of ['/api/app/families/score?id=12', '/api/app/families/score?id=12&before=901']) {
    for (const h of [ops, users]) {
      const r = await call('GET', p, undefined, h);
      assert.equal(r.status, 200, `${p}: ${JSON.stringify(r.json)}`);
      assert.equal(r.json.path, `/api/admin${p.slice('/api/app'.length)}`, 'sorgu uygulamaya olduğu gibi gider');
      assert.equal(r.json.more, true);
      assert.deepEqual([r.json.family.level, r.json.family.name, r.json.family.xp], [3, 'Güçlenen Aile', 16_250]);
      // People by their 8-digit ID; a movement taken back with when and why.
      assert.deepEqual(r.json.events[0].person, { name: 'Ayşe', no: '10482930' });
      assert.equal(r.json.events[0].held, true, 'bekletilirken yazılan hareket (Faz 6)');
      assert.deepEqual(r.json.events[1].reversed, { at: '2026-11-29T14:30:00.000Z', reason: 'Yanlış aile' });
    }
    for (const h of [fin, ro, complaints]) assert.equal((await call('GET', p, undefined, h)).status, 403, p);
  }
  for (const h of [ops, users]) {
    const r = await call('GET', '/api/app/families/tasks', undefined, h);
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.equal(r.json.path, '/api/admin/families/tasks');
    assert.deepEqual([r.json.tasks[0].id, r.json.tasks[0].scope, r.json.tasks[0].abp], ['ortak-oda', 'family', 50]);
    assert.ok(r.json.metrics.includes('members_chat'));
  }
  for (const h of [fin, ro, complaints]) assert.equal((await call('GET', '/api/app/families/tasks', undefined, h)).status, 403);

  const writes = [
    ['/api/app/families/score', { id: '12', axp: -500, user: '10482930', akp: -20, reason: 'Hileli sohbet' }],
    ['/api/app/families/score/reverse', { event: '901', reason: 'Yanlış aile' }],
    ['/api/app/families/tasks', { id: 'ozel-bayram', name: 'Bayram buluşması', description: '', scope: 'special', metric: 'room_min', goal: 60, each: 1, akp: 30, abp: 20, minMembers: 0, startsAt: '2026-12-20T07:00:00.000Z', endsAt: '2026-12-23T21:00:00.000Z', active: true, sort: 90 }],
  ] as const;
  for (const [p, body] of writes) {
    for (const [h, who] of [[ops, 'ops@test.local'], [users, 'aile@test.local']] as const) {
      const r = await call('POST', p, body, h);
      assert.equal(r.status, 200, `${p}: ${JSON.stringify(r.json)}`);
      assert.equal(seen.at(-1)!.path, `/api/admin${p.slice('/api/app'.length)}`);
      assert.deepEqual(JSON.parse(seen.at(-1)!.body), body);
      assert.equal(seen.at(-1)!.user.email, who);
      const log = env.db.get('SELECT actor, after FROM audit_logs WHERE action = ? ORDER BY id DESC LIMIT 1', `app${p.slice('/api/app'.length).replace(/\//g, '.')}`)!;
      assert.ok(log.actor.includes(who), p);
      assert.deepEqual(JSON.parse(log.after).body, body);
    }
    for (const h of [fin, ro, complaints]) assert.equal((await call('POST', p, body, h)).status, 403, p);
  }
  assert.ok(env.db.get("SELECT 1 FROM audit_logs WHERE action = 'app.families.score.reverse'"));

  // The app's refusals come back with its own sentence.
  for (const [p, body, status, error] of [
    ['/api/app/families/score', writes[0][1], 404, 'Bu kişi bu ailede değil'],
    ['/api/app/families/score/reverse', writes[1][1], 409, 'Bu puan hareketi zaten geri alınmış'],
    ['/api/app/families/tasks', { ...writes[2][1], scope: 'family', metric: 'members' }, 400, 'Ortak görev kişiye katkı puanı vermez; birlik puanı yaz'],
  ] as const) {
    refuse = { status, error };
    const no = await call('POST', p, body, users);
    refuse = null;
    assert.equal(no.status, status, p);
    assert.equal(no.json.error, error, p);
  }
});

// Aile Faz 4: Aile Mücadelesi (the challenges, a result kept or voided, a challenge stopped) is the family programme's
// own running as its points: the page's staff (Kullanıcılar), not Şikâyetler' alone.
test('Aile Mücadelesi: liste, itiraz kararı (geçerli / geçersiz) ve durdurma Kullanıcılar yetkisiyle; yazmalar denetim kaydında; ret cümlesi aynen', async () => {
  for (const [method, path] of [
    ['GET', '/api/admin/families/challenges'],
    ['POST', '/api/admin/families/challenges/resolve'],
    ['POST', '/api/admin/families/challenges/cancel'],
  ]) {
    assert.deepEqual(APP_ROUTES.find(([m, p]) => m === method && p === path)?.[2], 'app.users', `${method} ${path}`);
  }
  env.as('operations_manager', 'ops@test.local');
  env.as('finance_manager', 'fin@test.local');
  env.as('read_only', 'ro@test.local');
  env.db.run("INSERT INTO roles (key, name, scope, permissions) VALUES ('aile_ekibi', 'Aile ekibi', 'platform', '[\"app.users\"]') ON CONFLICT (key) DO NOTHING");
  env.db.run("INSERT INTO roles (key, name, scope, permissions) VALUES ('sikayet_ekibi', 'Şikâyet ekibi', 'platform', '[\"app.complaints\"]') ON CONFLICT (key) DO NOTHING");
  env.as('aile_ekibi', 'aile@test.local');
  env.as('sikayet_ekibi', 'sikayet@test.local');
  const [ops, fin, ro, users, complaints] = await Promise.all(['ops@test.local', 'fin@test.local', 'ro@test.local', 'aile@test.local', 'sikayet@test.local'].map(loginAs));

  for (const p of ['/api/app/families/challenges', '/api/app/families/challenges?status=disputed', '/api/app/families/challenges?status=accepted']) {
    for (const h of [ops, users]) {
      const r = await call('GET', p, undefined, h);
      assert.equal(r.status, 200, `${p}: ${JSON.stringify(r.json)}`);
      assert.equal(r.json.path, `/api/admin${p.slice('/api/app'.length)}`, 'süzgeç uygulamaya olduğu gibi gider');
      const [disputed, live] = r.json.challenges;
      assert.deepEqual([disputed.status, disputed.rawStatus, disputed.winner, disputed.from.score, disputed.to.score], ['disputed', 'disputed', '12', 420, 300]);
      // Who disputed by name and 8-digit ID; both sides' parts.
      assert.deepEqual(disputed.disputeBy, { name: 'Ayşe', no: '10482930' });
      assert.equal(disputed.dispute.text, 'Karşı aile sahte hesaplarla sohbet etti');
      assert.deepEqual(disputed.to.parts, { room: 100, chat: 80, peers: 30, tasks: 0, people: 90, gifts: 0 });
      assert.deepEqual([live.status, live.rawStatus, live.from.score], ['live', 'accepted', 95]);
    }
    for (const h of [fin, ro, complaints]) assert.equal((await call('GET', p, undefined, h)).status, 403, p);
  }

  const writes = [
    ['/api/app/families/challenges/resolve', { id: '7', outcome: 'keep', reason: 'Puanlar incelendi, hile yok' }],
    ['/api/app/families/challenges/resolve', { id: '7', outcome: 'void', reason: 'Sahte hesaplarla sohbet puanı' }],
    ['/api/app/families/challenges/cancel', { id: '9', reason: 'Ailelerden biri askıya alındı' }],
  ] as const;
  for (const [p, body] of writes) {
    for (const [h, who] of [[ops, 'ops@test.local'], [users, 'aile@test.local']] as const) {
      const r = await call('POST', p, body, h);
      assert.equal(r.status, 200, `${p}: ${JSON.stringify(r.json)}`);
      assert.equal(seen.at(-1)!.path, `/api/admin${p.slice('/api/app'.length)}`);
      assert.deepEqual(JSON.parse(seen.at(-1)!.body), body);
      assert.equal(seen.at(-1)!.user.email, who);
      const log = env.db.get('SELECT actor, after FROM audit_logs WHERE action = ? ORDER BY id DESC LIMIT 1', `app${p.slice('/api/app'.length).replace(/\//g, '.')}`)!;
      assert.ok(log.actor.includes(who), p);
      assert.deepEqual(JSON.parse(log.after).body, body);
    }
    for (const h of [fin, ro, complaints]) assert.equal((await call('POST', p, body, h)).status, 403, p);
  }
  assert.ok(env.db.get("SELECT 1 FROM audit_logs WHERE action = 'app.families.challenges.resolve'"));
  assert.ok(env.db.get("SELECT 1 FROM audit_logs WHERE action = 'app.families.challenges.cancel'"));

  // The app's refusals come back with its own sentence.
  for (const [p, body, status, error] of [
    ['/api/app/families/challenges/resolve', writes[0][1], 409, 'Yalnız biten ya da itiraz edilen mücadeleye karar verilir'],
    ['/api/app/families/challenges/resolve', { id: '99', outcome: 'void', reason: 'Yok' }, 404, 'Bu mücadele yok'],
    ['/api/app/families/challenges/resolve', { id: '7', outcome: 'void', reason: 'ab' }, 400, 'Gerekçe 3–300 harf olmalı'],
    ['/api/app/families/challenges/cancel', writes[2][1], 409, 'Bu mücadele zaten bitti; sonucuna karar verilebilir'],
  ] as const) {
    refuse = { status, error };
    const no = await call('POST', p, body, users);
    refuse = null;
    assert.equal(no.status, status, p);
    assert.equal(no.json.error, error, p);
  }
});

// Aile Faz 5: the collection (its pieces; one given to a family or taken back) and Birlik Anıtı are the family
// programme's own running as its points and challenges: the page's staff (Kullanıcılar), not Şikâyetler' alone.
test('Aile koleksiyonu ve Birlik Anıtı: parçalar, ekleme ve değiştirme, aileye ve üyeye parça verme ve geri alma, ailenin Anıtı ve üyelerin parçaları Kullanıcılar yetkisiyle; yazmalar denetim kaydında; ret cümlesi aynen', async () => {
  for (const [method, path] of [
    ['GET', '/api/admin/families/items'],
    ['POST', '/api/admin/families/items'],
    ['POST', '/api/admin/families/items/grant'],
    ['POST', '/api/admin/families/items/revoke'],
    ['POST', '/api/admin/families/items/delete'],
    ['GET', '/api/admin/families/monument'],
  ]) {
    assert.deepEqual(APP_ROUTES.find(([m, p]) => m === method && p === path)?.[2], 'app.users', `${method} ${path}`);
  }
  env.as('operations_manager', 'ops@test.local');
  env.as('finance_manager', 'fin@test.local');
  env.as('read_only', 'ro@test.local');
  env.db.run("INSERT INTO roles (key, name, scope, permissions) VALUES ('aile_ekibi', 'Aile ekibi', 'platform', '[\"app.users\"]') ON CONFLICT (key) DO NOTHING");
  env.db.run("INSERT INTO roles (key, name, scope, permissions) VALUES ('sikayet_ekibi', 'Şikâyet ekibi', 'platform', '[\"app.complaints\"]') ON CONFLICT (key) DO NOTHING");
  env.as('aile_ekibi', 'aile@test.local');
  env.as('sikayet_ekibi', 'sikayet@test.local');
  const [ops, fin, ro, users, complaints] = await Promise.all(['ops@test.local', 'fin@test.local', 'ro@test.local', 'aile@test.local', 'sikayet@test.local'].map(loginAs));

  for (const h of [ops, users]) {
    const r = await call('GET', '/api/app/families/items', undefined, h);
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.equal(r.json.path, '/api/admin/families/items');
    const [kule, sadik] = r.json.items;
    assert.deepEqual([kule.id, kule.scope, kule.source, kule.requirement, kule.days, kule.colors], ['anit-kule', 'family', 'monument', 4, 30, ['#3DD6C6', '#2A7FFF']]);
    assert.deepEqual([sadik.scope, sadik.keeps, sadik.days], ['member', true, null]);
    assert.equal(r.json.kinds.chat_theme, 'Sohbet teması');
  }
  for (const p of ['/api/app/families/monument?id=12']) {
    for (const h of [ops, users]) {
      const r = await call('GET', p, undefined, h);
      assert.equal(r.status, 200, `${p}: ${JSON.stringify(r.json)}`);
      assert.equal(r.json.path, '/api/admin/families/monument?id=12', 'aile uygulamaya olduğu gibi gider');
      assert.deepEqual([r.json.seasons[0].season, r.json.seasons[0].stage, r.json.seasons[0].reached['4']], ['2026-11-01', 4, '2026-11-28T21:00:00.000Z']);
      assert.deepEqual([r.json.owned[0].item.id, r.json.owned[0].source, r.json.owned[1].revoked], ['anit-kule', '2026-11-01:4', '2026-11-02T10:00:00.000Z']);
      // The members' pieces as the app gives them: the person by name and 8-digit ID, here or kept from another family.
      assert.deepEqual(r.json.memberOwned.map((o: any) => [o.item.id, o.person.name, o.person.id, o.here, o.equipped]), [['unvan-sadik', 'Ayşe', '10057925', true, true], ['unvan-sadik', 'Can', '10057926', false, false]]);
      assert.equal(r.json.memberOwnedMore, true, 'üyelerin 300’den fazla parçası');
    }
  }
  for (const p of ['/api/app/families/items', '/api/app/families/monument?id=12']) {
    for (const h of [fin, ro, complaints]) assert.equal((await call('GET', p, undefined, h)).status, 403, p);
  }

  const piece = { id: 'rozet-bayram', kind: 'badge', scope: 'family', name: 'Bayram Rozeti', description: 'Bayram haftasında yönetimden', art: '🎉', colors: ['#F6BD60', '#FF5FA2'], source: 'staff', requirement: 0, days: 7, keeps: false, active: true, sort: 300 };
  const writes = [
    ['/api/app/families/items', piece],
    ['/api/app/families/items', { ...piece, active: false }],
    ['/api/app/families/items/grant', { id: '12', item: 'rozet-bayram', reason: 'Bayram etkinliğinin birincisi' }],
    ['/api/app/families/items/revoke', { id: '12', item: 'anit-kule', reason: 'Anıt puanı hileyle toplandı' }],
    // A member's piece: to one of the family's members and back, by their 8-digit ID (`member`).
    ['/api/app/families/items/grant', { id: '12', item: 'unvan-sadik', reason: 'Ailesinin etkinliğinde birinci', member: '10057925' }],
    ['/api/app/families/items/revoke', { id: '12', item: 'unvan-sadik', reason: 'Hileli katkı', member: '10057925' }],
  ] as const;
  for (const [p, body] of writes) {
    for (const [h, who] of [[ops, 'ops@test.local'], [users, 'aile@test.local']] as const) {
      const r = await call('POST', p, body, h);
      assert.equal(r.status, 200, `${p}: ${JSON.stringify(r.json)}`);
      assert.equal(seen.at(-1)!.path, `/api/admin${p.slice('/api/app'.length)}`);
      assert.deepEqual(JSON.parse(seen.at(-1)!.body), body);
      assert.equal(seen.at(-1)!.user.email, who);
      const log = env.db.get('SELECT actor, after FROM audit_logs WHERE action = ? ORDER BY id DESC LIMIT 1', `app${p.slice('/api/app'.length).replace(/\//g, '.')}`)!;
      assert.ok(log.actor.includes(who), p);
      assert.deepEqual(JSON.parse(log.after).body, body);
    }
    for (const h of [fin, ro, complaints]) assert.equal((await call('POST', p, body, h)).status, 403, p);
  }
  for (const action of ['app.families.items', 'app.families.items.grant', 'app.families.items.revoke']) assert.ok(env.db.get('SELECT 1 FROM audit_logs WHERE action = ?', action), action);

  // The app's refusals come back with its own sentence.
  for (const [p, body, status, error] of [
    ['/api/app/families/items', { ...piece, scope: 'member', source: 'staff' }, 409, 'Bir parçanın ailenin mi kişinin mi olduğu değişmez; yeni parça ekle'],
    ['/api/app/families/items', { ...piece, source: 'chest', requirement: 7 }, 400, 'Sandık parçasının koşulu sandık türüdür (1–4)'],
    ['/api/app/families/items/grant', writes[2][1], 409, 'Bu parça ailede zaten var'],
    ['/api/app/families/items/grant', { ...writes[2][1], item: 'yok-boyle' }, 404, 'Bu parça yok'],
    ['/api/app/families/items/grant', writes[2][1], 409, 'Bu parça kapalı: önce Koleksiyon sekmesinden açın'],
    ['/api/app/families/items/grant', { ...writes[4][1], member: '' }, 400, 'Üyenin 8 haneli ID’sini yaz'],
    ['/api/app/families/items/grant', { ...writes[4][1], member: '10579259' }, 404, 'Bu ID bu ailenin üyesi değil'],
    ['/api/app/families/items/grant', writes[4][1], 409, 'Bu parça bu üyede zaten var'],
    ['/api/app/families/items/revoke', writes[3][1], 404, 'Bu parça ailede yok'],
    ['/api/app/families/items/revoke', writes[5][1], 404, 'Bu parça bu üyede yok'],
    ['/api/app/families/items/revoke', { ...writes[3][1], reason: 'ab' }, 400, 'Gerekçe 3–300 harf olmalı'],
    // The item form's three the app used to change silently: refused now, in its words.
    ['/api/app/families/items', { ...piece, description: 'x'.repeat(161) }, 400, 'Açıklama en çok 160 harf olmalı'],
    ['/api/app/families/items', { ...piece, days: 400 }, 400, 'Süre 1–365 gün olmalı (boş: kalıcı)'],
    ['/api/app/families/items', { ...piece, sort: 20_000 }, 400, 'Sıra 0–10.000 olmalı'],
  ] as const) {
    refuse = { status, error };
    const no = await call('POST', p, body, users);
    refuse = null;
    assert.equal(no.status, status, p);
    assert.equal(no.json.error, error, p);
  }
});

// Aile Faz 6: the scan's flags and staff's decisions on them are the family programme's running as its points and
// collection: the page's staff (Kullanıcılar), not Şikâyetler' alone.
test('Aile güvenliği: şüpheli kayıtlar, karar (beklet, serbest bırak, puanları geri al, temizle) ve şimdi tara Kullanıcılar yetkisiyle; kararlar ve tarama denetim kaydında; ret cümlesi aynen', async () => {
  for (const [method, path] of [
    ['GET', '/api/admin/families/suspicions'],
    ['POST', '/api/admin/families/suspicions/decide'],
    ['POST', '/api/admin/families/suspicions/scan'],
  ]) {
    assert.deepEqual(APP_ROUTES.find(([m, p]) => m === method && p === path)?.[2], 'app.users', `${method} ${path}`);
  }
  env.as('operations_manager', 'ops@test.local');
  env.as('finance_manager', 'fin@test.local');
  env.as('read_only', 'ro@test.local');
  env.db.run("INSERT INTO roles (key, name, scope, permissions) VALUES ('aile_ekibi', 'Aile ekibi', 'platform', '[\"app.users\"]') ON CONFLICT (key) DO NOTHING");
  env.db.run("INSERT INTO roles (key, name, scope, permissions) VALUES ('sikayet_ekibi', 'Şikâyet ekibi', 'platform', '[\"app.complaints\"]') ON CONFLICT (key) DO NOTHING");
  env.as('aile_ekibi', 'aile@test.local');
  env.as('sikayet_ekibi', 'sikayet@test.local');
  const [ops, fin, ro, users, complaints] = await Promise.all(['ops@test.local', 'fin@test.local', 'ro@test.local', 'aile@test.local', 'sikayet@test.local'].map(loginAs));

  // The list, by state, as the app gives it: a person by name and 8-digit ID, the family, the appeal, the decision.
  for (const p of ['/api/app/families/suspicions', '/api/app/families/suspicions?status=held']) {
    for (const h of [ops, users]) {
      const r = await call('GET', p, undefined, h);
      assert.equal(r.status, 200, `${p}: ${JSON.stringify(r.json)}`);
      assert.equal(r.json.path, p.replace('/api/app/', '/api/admin/'), 'durum uygulamaya olduğu gibi gider');
      const [held, open] = r.json.suspicions;
      assert.deepEqual([held.status, held.person.no, held.family.id, held.family.tag, held.detail.with, held.appeal.text, held.decided.by.name], ['held', '104829301459', '12', 'GK', '10482931', 'Kardeşimle birbirimize doğum günü hediyesi gönderdik.', 'Finance Control · Ops']);
      assert.equal(r.json.more, true, 'daha fazlası var');
      assert.deepEqual([open.kind, open.detail.accounts, open.decided, open.appeal], ['shared_device', 3, null, null]);
      assert.deepEqual(r.json.counts, { open: 1, held: 1 });
    }
    for (const h of [fin, ro, complaints]) assert.equal((await call('GET', p, undefined, h)).status, 403, p);
  }

  // The decisions and the scan: the body as the page sends it, the panel user named, a row in the audit log.
  const writes = [
    ['/api/app/families/suspicions/decide', { id: '1', action: 'hold', reason: 'Aynı telefondan üç hesap: inceleniyor' }, { ok: true, reversed: 0, released: 0 }],
    ['/api/app/families/suspicions/decide', { id: '2', action: 'release', reason: 'İtiraz inandırıcı: kardeşler' }, { ok: true, reversed: 0, released: 6 }],
    ['/api/app/families/suspicions/decide', { id: '2', action: 'reverse', reason: 'Ayarlanmış hediyeler', days: 14 }, { ok: true, reversed: 4, released: 0 }],
    ['/api/app/families/suspicions/decide', { id: '1', action: 'clear', reason: 'Aynı evden aile üyeleri' }, { ok: true, reversed: 0, released: 0 }],
    ['/api/app/families/suspicions/scan', {}, { found: 2, fresh: 1, off: false, counts: { open: 3, held: 1 } }],
  ] as const;
  for (const [p, body, answer] of writes) {
    for (const [h, who] of [[ops, 'ops@test.local'], [users, 'aile@test.local']] as const) {
      const r = await call('POST', p, body, h);
      assert.equal(r.status, 200, `${p}: ${JSON.stringify(r.json)}`);
      assert.deepEqual(r.json, answer, p);
      assert.equal(seen.at(-1)!.path, `/api/admin${p.slice('/api/app'.length)}`);
      assert.deepEqual(JSON.parse(seen.at(-1)!.body), body);
      assert.equal(seen.at(-1)!.user.email, who);
      const log = env.db.get('SELECT actor, after FROM audit_logs WHERE action = ? ORDER BY id DESC LIMIT 1', `app${p.slice('/api/app'.length).replace(/\//g, '.')}`)!;
      assert.ok(log.actor.includes(who), p);
      assert.deepEqual(JSON.parse(log.after).body, body);
    }
    for (const h of [fin, ro, complaints]) assert.equal((await call('POST', p, body, h)).status, 403, p);
  }
  for (const action of ['app.families.suspicions.decide', 'app.families.suspicions.scan']) assert.ok(env.db.get('SELECT 1 FROM audit_logs WHERE action = ?', action), action);

  // The app's refusals come back with its own sentence.
  for (const [body, status, error] of [
    [{ id: '1', action: 'release', reason: 'Serbest' }, 409, 'Yalnız bekletilen puanlar serbest bırakılır'],
    [{ id: '4', action: 'hold', reason: 'Yeniden bak' }, 409, 'Bu kişinin puanları zaten geri alındı'],
    [{ id: '99', action: 'clear', reason: 'Sorun yok' }, 404, 'Bu kayıt yok'],
    [{ id: '1', action: 'reverse', reason: 'Hile', days: 45 }, 400, 'Geri alınacak gün sayısı 1–30 olmalı'],
    [{ id: '1', action: 'hold', reason: 'ab' }, 400, 'Gerekçe 3–300 harf olmalı'],
  ] as const) {
    refuse = { status, error };
    const no = await call('POST', '/api/app/families/suspicions/decide', body, users);
    refuse = null;
    assert.equal(no.status, status, error);
    assert.equal(no.json.error, error);
  }
});

test('Özel albüm: Kullanıcılar yetkisiyle görülür ve fotoğraf kaldırılır; kaldırma denetim kaydına yazılır; ret cümlesi aynen', async () => {
  for (const [method, path] of [['GET', '/api/admin/private-album'], ['POST', '/api/admin/private-album/remove']]) {
    assert.deepEqual(APP_ROUTES.find(([m, p]) => m === method && p === path)?.[2], 'app.users', `${method} ${path}`);
  }
  env.as('operations_manager', 'ops-album@test.local');
  env.as('finance_manager', 'fin-album@test.local');
  const ops = await loginAs('ops-album@test.local');
  const fin = await loginAs('fin-album@test.local');
  const user = '6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4d';
  const r = await call('GET', `/api/app/private-album?user=${user}`, undefined, ops);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.path, `/api/admin/private-album?user=${user}`);
  const body = { user, id: 7, reason: 'Şikâyet: uygunsuz' };
  const out = await call('POST', '/api/app/private-album/remove', body, ops);
  assert.equal(out.status, 200, JSON.stringify(out.json));
  assert.equal(seen.at(-1)!.path, '/api/admin/private-album/remove');
  assert.deepEqual(JSON.parse(seen.at(-1)!.body), body);
  const log = env.db.get("SELECT actor, after FROM audit_logs WHERE action = 'app.private-album.remove' ORDER BY id DESC LIMIT 1")!;
  assert.match(log.actor, /ops-album@test\.local/);
  assert.deepEqual(JSON.parse(log.after).body, body);
  assert.equal((await call('GET', `/api/app/private-album?user=${user}`, undefined, fin)).status, 403);
  assert.equal((await call('POST', '/api/app/private-album/remove', body, fin)).status, 403);
  refuse = { status: 404, error: 'Fotoğraf bulunamadı' };
  const no = await call('POST', '/api/app/private-album/remove', body, ops);
  refuse = null;
  assert.equal(no.status, 404);
  assert.equal(no.json.error, 'Fotoğraf bulunamadı');
});

test('Bağlar: Kullanıcılar yetkisiyle; puan ve bitirme uygulamaya aynen gider, kaydı düşer; finans yöneticisi göremez', async () => {
  env.as('operations_manager', 'ops-bag@test.local');
  env.as('finance_manager', 'fin-bag@test.local');
  const ops = await loginAs('ops-bag@test.local');
  const fin = await loginAs('fin-bag@test.local');
  const r = await call('GET', '/api/app/bonds?status=active&offset=0&kind=kanka&q=384920175562', undefined, ops);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.path, '/api/admin/bonds?status=active&offset=0&kind=kanka&q=384920175562');
  assert.equal((await call('GET', '/api/app/bonds/stats', undefined, ops)).status, 200);
  for (const [what, body] of [['score', { id: 7, amount: -5, reason: 'Destek talebi' }], ['end', { id: 7, reason: 'Kural ihlali' }]] as const) {
    assert.deepEqual(APP_ROUTES.find(([m, p]) => m === 'POST' && p === `/api/admin/bonds/${what}`)?.[2], 'app.users');
    assert.equal((await call('POST', `/api/app/bonds/${what}`, body, ops)).status, 200);
    assert.equal(seen.at(-1)!.path, `/api/admin/bonds/${what}`);
    assert.deepEqual(JSON.parse(seen.at(-1)!.body), body);
    assert.ok(env.db.get(`SELECT 1 FROM audit_logs WHERE action = 'app.bonds.${what}'`));
    assert.equal((await call('POST', `/api/app/bonds/${what}`, body, fin)).status, 403);
  }
  for (const p of ['', '/stats']) assert.equal((await call('GET', `/api/app/bonds${p}`, undefined, fin)).status, 403);
});

test('İlişkiler: Kullanıcılar yetkisiyle okunur; arama ve sayfa uygulamaya aynen gider; finans yöneticisi göremez', async () => {
  for (const [method, path] of [['GET', '/api/admin/relationships'], ['GET', '/api/admin/relationships/stats']]) {
    assert.deepEqual(APP_ROUTES.find(([m, p]) => m === method && p === path)?.[2], 'app.users', `${method} ${path}`);
  }
  env.as('operations_manager', 'ops-rel@test.local');
  env.as('finance_manager', 'fin-rel@test.local');
  const ops = await loginAs('ops-rel@test.local');
  const fin = await loginAs('fin-rel@test.local');
  const r = await call('GET', '/api/app/relationships?status=active&offset=50&q=384920175562', undefined, ops);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.path, '/api/admin/relationships?status=active&offset=50&q=384920175562');
  assert.equal((await call('GET', '/api/app/relationships/stats', undefined, ops)).status, 200);
  assert.equal((await call('GET', '/api/app/relationships', undefined, fin)).status, 403);
  assert.equal((await call('GET', '/api/app/relationships/stats', undefined, fin)).status, 403);
  // Faz 2: a correction of a couple's İDP goes on as it is and is written in this panel's audit log too.
  assert.deepEqual(APP_ROUTES.find(([m, p]) => m === 'POST' && p === '/api/admin/relationships/xp')?.[2], 'app.users');
  const body = { id: 7, amount: -250, reason: 'İptal edilen hediye' };
  const fix = await call('POST', '/api/app/relationships/xp', body, ops);
  assert.equal(fix.status, 200, JSON.stringify(fix.json));
  assert.equal(seen.at(-1)!.path, '/api/admin/relationships/xp');
  assert.deepEqual(JSON.parse(seen.at(-1)!.body), body);
  assert.ok(env.db.get("SELECT 1 FROM audit_logs WHERE action = 'app.relationships.xp'"));
  assert.equal((await call('POST', '/api/app/relationships/xp', body, fin)).status, 403);
  // Faz 3: Çift Sıralaması to watch, and closing a finished period by hand (audited here too).
  for (const [method, path] of [['GET', '/api/admin/relationships/rankings'], ['POST', '/api/admin/relationships/rankings/close']]) {
    assert.deepEqual(APP_ROUTES.find(([m, p]) => m === method && p === path)?.[2], 'app.users', `${method} ${path}`);
  }
  const board = await call('GET', '/api/app/relationships/rankings?board=week&period=2026-11-16', undefined, ops);
  assert.equal(board.status, 200, JSON.stringify(board.json));
  assert.equal(board.json.path, '/api/admin/relationships/rankings?board=week&period=2026-11-16');
  const close = { board: 'week', period: '2026-11-16' };
  assert.equal((await call('POST', '/api/app/relationships/rankings/close', close, ops)).status, 200);
  assert.equal(seen.at(-1)!.path, '/api/admin/relationships/rankings/close');
  assert.deepEqual(JSON.parse(seen.at(-1)!.body), close);
  assert.ok(env.db.get("SELECT 1 FROM audit_logs WHERE action = 'app.relationships.rankings.close'"));
  assert.equal((await call('GET', '/api/app/relationships/rankings', undefined, fin)).status, 403);
  assert.equal((await call('POST', '/api/app/relationships/rankings/close', close, fin)).status, 403);
  // Faz 4: the written memories, and removing one (audited here too).
  for (const [method, path] of [['GET', '/api/admin/relationships/memories'], ['POST', '/api/admin/relationships/memories/delete']]) {
    assert.deepEqual(APP_ROUTES.find(([m, p]) => m === method && p === path)?.[2], 'app.users', `${method} ${path}`);
  }
  const mem = await call('GET', '/api/app/relationships/memories?offset=50', undefined, ops);
  assert.equal(mem.status, 200, JSON.stringify(mem.json));
  assert.equal(mem.json.path, '/api/admin/relationships/memories?offset=50');
  const gone = { id: 12, reason: 'Hakaret içeriyor' };
  assert.equal((await call('POST', '/api/app/relationships/memories/delete', gone, ops)).status, 200);
  assert.deepEqual(JSON.parse(seen.at(-1)!.body), gone);
  assert.ok(env.db.get("SELECT 1 FROM audit_logs WHERE action = 'app.relationships.memories.delete'"));
  assert.equal((await call('GET', '/api/app/relationships/memories', undefined, fin)).status, 403);
  // Faz 6: Şüpheli hareketler, read only.
  assert.deepEqual(APP_ROUTES.find(([m, p]) => m === 'GET' && p === '/api/admin/relationships/suspicious')?.[2], 'app.users');
  assert.equal((await call('GET', '/api/app/relationships/suspicious', undefined, ops)).status, 200);
  assert.equal((await call('GET', '/api/app/relationships/suspicious', undefined, fin)).status, 403);
});

test('Ses tanıtımı: Kullanıcılar yetkisiyle dinlenir ve kaldırılır; kaldırma denetim kaydına yazılır; ret cümlesi aynen', async () => {
  for (const [method, path] of [['GET', '/api/admin/voice'], ['POST', '/api/admin/voice/clear']]) {
    assert.deepEqual(APP_ROUTES.find(([m, p]) => m === method && p === path)?.[2], 'app.users', `${method} ${path}`);
  }
  env.as('operations_manager', 'ops-ses@test.local');
  env.as('finance_manager', 'fin-ses@test.local');
  env.as('read_only', 'ro-ses@test.local');
  const ops = await loginAs('ops-ses@test.local');
  const fin = await loginAs('fin-ses@test.local');
  const ro = await loginAs('ro-ses@test.local');
  const user = '6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4c';
  const r = await call('GET', `/api/app/voice?user=${user}`, undefined, ops);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.path, `/api/admin/voice?user=${user}`);
  const body = { user, reason: 'Şikâyet: hakaret' };
  const out = await call('POST', '/api/app/voice/clear', body, ops);
  assert.equal(out.status, 200, JSON.stringify(out.json));
  assert.equal(seen.at(-1)!.path, '/api/admin/voice/clear');
  assert.deepEqual(JSON.parse(seen.at(-1)!.body), body);
  assert.equal(seen.at(-1)!.user.email, 'ops-ses@test.local');
  const log = env.db.get("SELECT actor, after FROM audit_logs WHERE action = 'app.voice.clear' ORDER BY id DESC LIMIT 1")!;
  assert.match(log.actor, /ops-ses@test\.local/);
  assert.deepEqual(JSON.parse(log.after).body, body);
  for (const h of [fin, ro]) {
    assert.equal((await call('GET', `/api/app/voice?user=${user}`, undefined, h)).status, 403);
    assert.equal((await call('POST', '/api/app/voice/clear', { user }, h)).status, 403);
  }
  refuse = { status: 404, error: 'Kullanıcı bulunamadı' };
  const no = await call('POST', '/api/app/voice/clear', { user }, ops);
  refuse = null;
  assert.equal(no.status, 404);
  assert.equal(no.json.error, 'Kullanıcı bulunamadı');
});

test('İz türleri: Hediyeler yetkisiyle; dört uç uygulamaya aynen gider ve denetim kaydına yazılır; iz resmi (markart) aynı yetkiyle yüklenir; ret cümlesi aynen', async () => {
  for (const [method, path] of [['GET', '/api/admin/mark-kinds'], ['POST', '/api/admin/mark-kinds'], ['POST', '/api/admin/mark-kinds/update'], ['POST', '/api/admin/mark-kinds/delete']]) {
    assert.deepEqual(APP_ROUTES.find(([m, p]) => m === method && p === path)?.[2], method === 'GET' ? ['app.gifts', 'app.gifts_view'] : 'app.gifts', `${method} ${path}`);
  }
  env.as('operations_manager', 'ops@test.local');
  env.as('finance_manager', 'fin@test.local');
  env.as('read_only', 'ro@test.local');
  // A role with Emojiler alone: no İz türleri, no overlay upload.
  env.db.run("INSERT INTO roles (key, name, scope, permissions) VALUES ('emoji', 'Emoji ekibi', 'platform', '[\"app.emojis\"]') ON CONFLICT (key) DO NOTHING");
  env.as('emoji', 'emoji@test.local');
  const ops = await loginAs('ops@test.local');
  const fin = await loginAs('fin@test.local');
  const ro = await loginAs('ro@test.local');
  const other = await loginAs('emoji@test.local');
  // The list: the overlay's address as this server's.
  const r = await call('GET', '/api/app/mark-kinds', undefined, ops);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(seen.at(-1)!.path, '/api/admin/mark-kinds');
  assert.equal(r.json.kinds[0].art.url, '/api/app/media/f/markart/u1/cam.png');
  assert.equal(r.json.limits.faceMax, 0.2);
  for (const h of [ro, other]) assert.equal((await call('GET', '/api/app/mark-kinds', undefined, h)).status, 403);
  // A new kind, a change (its picture taken off, its time back to the Canlı ayar's), turning it off, deleting it.
  for (const [path, body] of [
    ['/api/app/mark-kinds', { kind: 'camur', name: 'Çamur', art: `${appBase}/api/media/f/markart/u1/new`, minutes: 60, stack: 'refresh', enabled: true }],
    ['/api/app/mark-kinds/update', { kind: 'camur', name: 'Çamur Topu', art: null, minutes: null }],
    ['/api/app/mark-kinds/update', { kind: 'camur', enabled: false }],
    ['/api/app/mark-kinds/delete', { kind: 'camur' }],
  ] as const) {
    for (const h of [ops, fin]) {
      const out = await call('POST', path, body, h);
      assert.equal(out.status, 200, `${path}: ${JSON.stringify(out.json)}`);
      assert.equal(seen.at(-1)!.path, path.replace('/api/app/', '/api/admin/'));
      assert.deepEqual(JSON.parse(seen.at(-1)!.body), body);
    }
    assert.match(seen.at(-1)!.user.email, /fin@test\.local/);
    const log = env.db.get('SELECT actor, after FROM audit_logs WHERE action = ? ORDER BY id DESC LIMIT 1', `app${path.slice('/api/app'.length).replace(/\//g, '.')}`);
    assert.ok(log, path);
    assert.match(log.actor, /fin@test\.local/);
    assert.deepEqual(JSON.parse(log.after).body, body);
    for (const h of [ro, other]) assert.equal((await call('POST', path, body, h)).status, 403, `${path}`);
  }
  // The overlay streams to the app's storage as kind markart; only with Hediyeler.
  const up = await fetch(`${base}/api/app/upload?kind=markart`, { method: 'POST', headers: { ...ops, 'content-type': 'image/png' }, body: ICON });
  assert.equal(up.status, 200);
  assert.equal(((await up.json()) as { url: string }).url, `${appBase}/api/media/f/markart/u1/new`);
  assert.deepEqual(JSON.parse(seen.at(-1)!.body), { kind: 'markart', contentType: 'image/png', size: ICON.length });
  assert.deepEqual(stored.get('markart-1')!.body, ICON);
  for (const h of [other, ro]) assert.equal((await fetch(`${base}/api/app/upload?kind=markart`, { method: 'POST', headers: { ...h, 'content-type': 'image/png' }, body: ICON })).status, 403);
  // Its stored file opens for the page.
  assert.equal((await fetch(`${base}/api/app/media/f/markart/u1/cam.png`, { headers: ops })).status, 200);
  // The app's refusals in its words: the pixel check, a kind in use, one that isn't there, the checker down.
  for (const [status, path, body, error] of [
    [400, '/api/app/mark-kinds', { kind: 'camur', name: 'Çamur', art: 'x' }, "İz resmi yüzü kapatıyor: ortadaki dairenin en çok %20'si dolu olabilir, bunda %64. Çizimi kenarlara alın, ortayı boş bırakın"],
    [409, '/api/app/mark-kinds', { kind: 'kaka', name: 'Kaka' }, '"kaka" türü zaten var (Kaka İzi); onu düzenleyin'],
    [409, '/api/app/mark-kinds/delete', { kind: 'kirik-cam' }, 'Bu türü kullanan hediyeler var: Terlik Geldi!, Cam Tamiri. Önce onların profil izi kuralını değiştirin ya da kaldırın.'],
    [404, '/api/app/mark-kinds/update', { kind: 'yok', name: 'Yok' }, 'İz türü bulunamadı'],
    [503, '/api/app/mark-kinds/update', { kind: 'camur', art: 'x' }, 'Sunucu iz resmini şu an denetleyemiyor; biraz sonra yeniden deneyin'],
  ] as const) {
    refuse = { status, error };
    const no = await call('POST', path, body, ops);
    refuse = null;
    assert.equal(no.status, status, error);
    assert.equal(no.json.error, error);
  }
  // A gift's rule names a kind and its time in minutes: as sent.
  const rule = { id: 'p8', enabled: true, mark: { role: 'leave', kind: 'kirik-cam', minutes: 1440 } };
  assert.equal((await call('POST', '/api/app/gifts/update', rule, ops)).status, 200);
  assert.deepEqual(JSON.parse(seen.at(-1)!.body), rule);
  refuse = { status: 400, error: `"camur" diye bir iz türü yok: önce Hediyeler › İz türleri'nden bu türü ekleyin` };
  const unknown = await call('POST', '/api/app/gifts', { name: 'Çamur Bombası', price: 500, cat: 'gameplay', icon: 'x', mark: { role: 'leave', kind: 'camur' } }, ops);
  refuse = null;
  assert.equal(unknown.status, 400);
  assert.match(unknown.json.error, /diye bir iz türü yok/);
});

test('Bağ işaretleri: Hediyeler yetkisiyle; uçlar uygulamaya aynen gider, denetime yazılır; resimler shopframe olarak aynı yetkiyle yüklenir; SVGA çevrilir', async () => {
  for (const [method, path] of [['GET', '/api/admin/bond-looks'], ['POST', '/api/admin/bond-looks/save'], ['POST', '/api/admin/bond-looks/clear']]) {
    assert.deepEqual(APP_ROUTES.find(([m, p]) => m === method && p === path)?.[2], method === 'GET' ? ['app.gifts', 'app.gifts_view'] : 'app.gifts', `${method} ${path}`);
  }
  env.as('operations_manager', 'ops2@test.local');
  env.as('read_only', 'ro2@test.local');
  env.db.run("INSERT INTO roles (key, name, scope, permissions) VALUES ('emoji2', 'Emoji ekibi 2', 'platform', '[\"app.emojis\"]') ON CONFLICT (key) DO NOTHING");
  env.as('emoji2', 'emoji2@test.local');
  const ops = await loginAs('ops2@test.local');
  const ro = await loginAs('ro2@test.local');
  const other = await loginAs('emoji2@test.local');
  const r = await call('GET', '/api/app/bond-looks', undefined, ops);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(seen.at(-1)!.path, '/api/admin/bond-looks');
  // The pictures' addresses as this server's, for the page to show.
  assert.equal(r.json.looks[0].motion.url, '/api/app/media/f/shopframe/u1/kalp.webp');
  for (const h of [ro, other]) assert.equal((await call('GET', '/api/app/bond-looks', undefined, h)).status, 403);
  for (const [path, body] of [
    ['/api/app/bond-looks/save', { kind: 'cift', level: 5, art: `${appBase}/api/media/f/shopframe/u1/new.png`, size: 2 }],
    ['/api/app/bond-looks/clear', { kind: 'cift', level: 5 }],
  ] as const) {
    const out = await call('POST', path, body, ops);
    assert.equal(out.status, 200, `${path}: ${JSON.stringify(out.json)}`);
    assert.equal(seen.at(-1)!.path, path.replace('/api/app/', '/api/admin/'));
    assert.deepEqual(JSON.parse(seen.at(-1)!.body), body);
    const log = env.db.get('SELECT actor FROM audit_logs WHERE action = ? ORDER BY id DESC LIMIT 1', `app${path.slice('/api/app'.length).replace(/\//g, '.')}`);
    assert.ok(log, path);
    assert.match(log.actor, /ops2@test\.local/);
    for (const h of [ro, other]) assert.equal((await call('POST', path, body, h)).status, 403, path);
  }
  // A picture goes to the app's storage as shopframe with Hediyeler too (Mağaza's kind).
  const up = await fetch(`${base}/api/app/upload?kind=shopframe`, { method: 'POST', headers: { ...ops, 'content-type': 'image/png' }, body: ICON });
  assert.equal(up.status, 200);
  assert.equal((await fetch(`${base}/api/app/upload?kind=shopframe`, { method: 'POST', headers: { ...other, 'content-type': 'image/png' }, body: ICON })).status, 403);
  // An SVGA: the app answers both pictures; the page gets them through this server too.
  const svga = await call('POST', '/api/app/bond-looks/svga', { source: `${appBase}/api/media/f/giftsource/u1/kalp.svga` }, ops);
  assert.equal(svga.status, 200, JSON.stringify(svga.json));
  assert.equal(seen.at(-1)!.path, '/api/admin/bond-looks/svga');
  assert.equal(svga.json.art, `${appBase}/api/media/f/shopframe/u1/bond-x.png`);
  assert.equal(svga.json.motionPreview, '/api/app/media/f/shopframe/u1/bond-x.webp');
  assert.ok(env.db.get("SELECT 1 FROM audit_logs WHERE action = 'app.bond-looks.svga'"));
  assert.equal((await call('POST', '/api/app/bond-looks/svga', { source: 'x' }, other)).status, 403);
});

test("uygulamanın PANEL_ROUTES'u: panelin çağırdığı her uç orada (uygulamanın deposu yanındaysa)", (t) => {
  // The app answers 403 to a route missing from its list, whatever this panel allows: both lists must have it. The
  // app's repo next to this one (cix), or FC_APP_REPO; elsewhere (CI of this repo alone) there is nothing to compare.
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const repo = process.env.FC_APP_REPO ?? resolve(root, '..', 'cix');
  const file = join(repo, 'server', 'api', 'panel.mjs');
  if (!existsSync(file)) return t.skip(`uygulamanın deposu yok: ${file}`);
  const src = readFileSync(file, 'utf8');
  const from = src.indexOf('export const PANEL_ROUTES');
  assert.ok(from >= 0, 'PANEL_ROUTES bulunamadı');
  const list = new Set([...src.slice(from, src.indexOf(']);', from)).matchAll(/'((?:GET|POST) \/api\/[^']+)'/g)].map((m) => m[1]));
  // APP_ROUTES and the calls made outside it (a file from a link, a frame's SVGA, the upload's address).
  const own = readFileSync(join(root, 'server', 'app-admin.ts'), 'utf8');
  const extra = [...own.matchAll(/appCall\(ctx, link, '(GET|POST)', '(\/api\/[^']+)'/g)].map((m) => `${m[1]} ${m[2]}`);
  assert.ok(extra.includes('POST /api/media/upload-url'));
  const missing = [...APP_ROUTES.map(([m, p]) => `${m} ${p}`), ...extra].filter((r) => !list.has(r));
  assert.deepEqual(missing, [], "uygulamanın PANEL_ROUTES'unda olmayan uçlar");
});

test('Emojiler: kendi yetkisiyle; paketler, çıkartmalar, sıra, orijinale dönme, resim yükleme ve bağlantıdan resim', async () => {
  env.as('operations_manager', 'ops@test.local');
  env.as('finance_manager', 'fin@test.local');
  env.as('read_only', 'ro@test.local');
  const ops = await loginAs('ops@test.local');
  const fin = await loginAs('fin@test.local');
  const ro = await loginAs('ro@test.local');
  for (const [method, path, body] of [
    ['GET', '/api/app/emoji', undefined],
    ['POST', '/api/app/emoji/packs', { name: 'Kedi Sarayı', price: 120 }],
    ['POST', '/api/app/emoji/packs/update', { id: 'fun', price: 70 }],
    ['POST', '/api/app/emoji/packs/reset', { id: 'fun' }],
    ['POST', '/api/app/emoji/packs/order', { ids: ['penguen', 'vip'] }],
    ['POST', '/api/app/emoji/packs/delete', { id: 'ep1' }],
    ['POST', '/api/app/emoji/stickers', { pack: 'ep1', name: 'Mırnav', art: 'x' }],
    ['POST', '/api/app/emoji/stickers/update', { id: 'vip-tac', name: 'Altın Taç' }],
    ['POST', '/api/app/emoji/stickers/reset', { id: 'vip-tac' }],
    ['POST', '/api/app/emoji/stickers/order', { pack: 'vip', ids: ['vip-elmas', 'vip-tac'] }],
    ['POST', '/api/app/emoji/stickers/delete', { id: 'es2' }],
  ] as const) {
    for (const h of [ops, fin]) assert.equal((await call(method, path, body, h)).status, 200, `${path}`);
    assert.equal(seen.at(-1)!.path, path.replace('/api/app/', '/api/admin/'));
    if (body) assert.deepEqual(JSON.parse(seen.at(-1)!.body), body);
    assert.equal((await call(method, path, body, ro)).status, 403, `salt okunur: ${path}`);
  }
  assert.ok(env.db.get("SELECT 1 FROM audit_logs WHERE action = 'app.emoji.packs.update'"));
  // A sticker's picture streams to the storage like a gift's icon; a Lottie (JSON) too.
  const res = await fetch(`${base}/api/app/upload?kind=stickerart`, { method: 'POST', headers: { ...ops, 'content-type': 'application/json' }, body: '{"v":"5.7.4"}' });
  assert.equal(res.status, 200);
  assert.deepEqual(JSON.parse(seen.at(-1)!.body), { kind: 'stickerart', contentType: 'application/json', size: 13 });
  assert.equal((await fetch(`${base}/api/app/upload?kind=stickerart`, { method: 'POST', headers: { ...ro, 'content-type': 'image/png' }, body: ICON })).status, 403);
  // From a link: the app downloads it; the address to save as it gave it, the preview through here.
  const got = await call('POST', '/api/app/emoji/fetch', { url: 'https://alanadi.com/emoji/kedi.png' }, ops);
  assert.equal(got.status, 200, JSON.stringify(got.json));
  assert.equal(got.json.preview, '/api/app/media/f/stickerart/u1/linked.png');
  assert.equal(seen.at(-1)!.path, '/api/admin/emoji/fetch');
  assert.ok(env.db.get("SELECT 1 FROM audit_logs WHERE action = 'app.emoji.fetch'"));
  assert.equal((await call('POST', '/api/app/emoji/fetch', { url: 'https://alanadi.com/x.png' }, ro)).status, 403);
  // The stored pictures open for whoever manages the emojis.
  assert.equal((await fetch(`${base}/api/app/media/f/stickerart/u1/x.png`, { headers: ops })).status, 200);
});

test('Mağaza: kendi yetkisiyle; eşyalar, sıra, orijinale dönme, çerçeve, balon, dalga ve koltuk rengi, resim ve giriş efekti videosu yükleme', async () => {
  env.as('operations_manager', 'ops@test.local');
  env.as('finance_manager', 'fin@test.local');
  env.as('read_only', 'ro@test.local');
  const ops = await loginAs('ops@test.local');
  const fin = await loginAs('fin@test.local');
  const ro = await loginAs('ro@test.local');
  for (const [method, path, body] of [
    ['GET', '/api/app/shop', undefined],
    ['POST', '/api/app/shop', { kind: 'frame', name: 'Gül Bahçesi', price: 500, days: 30, art: 'x' }],
    ['POST', '/api/app/shop/update', { id: 'fr-neon', price: 200, days: 14 }],
    ['POST', '/api/app/shop/reset', { id: 'fr-neon' }],
    ['POST', '/api/app/shop/order', { kind: 'frame', ids: ['sf1', 'fr-neon'] }],
    ['POST', '/api/app/shop/delete', { id: 'sf1' }],
    // A chat bubble with its picture's corners, and a voice wave: their look goes to the app as it is.
    ['POST', '/api/app/shop', { kind: 'bubble', name: 'Taçlı', price: 900, days: 30, art: 'x', look: { colors: ['#B45309', '#F59E0B'], text: '#1F1300', slice: { t: 40, r: 60, b: 40, l: 60 } } }],
    ['POST', '/api/app/shop/update', { id: 'sw2', art: null, look: { style: 'spin', colors: ['#00C2FF', '#0047FF', '#00FFB2'] } }],
    // A room's seat color: its color, price and days; the app's own colors change their color too.
    ['POST', '/api/app/shop', { kind: 'seat', name: 'Lacivert', price: 2500, days: 30, enabled: true, look: { color: '#1F2A5A' } }],
    ['POST', '/api/app/shop/update', { id: 'pembe', name: 'Açık Pembe', price: 2000, days: 0, enabled: true, look: { color: '#F4B6C8' } }],
  ] as const) {
    for (const h of [ops, fin]) assert.equal((await call(method, path, body, h)).status, 200, `${path}`);
    assert.equal(seen.at(-1)!.path, path.replace('/api/app/', '/api/admin/'));
    if (body) assert.deepEqual(JSON.parse(seen.at(-1)!.body), body);
    assert.equal((await call(method, path, body, ro)).status, 403, `salt okunur: ${path}`);
  }
  assert.ok(env.db.get("SELECT 1 FROM audit_logs WHERE action = 'app.shop.update'"));
  // A frame's picture, and an entry effect's video (the gift video kinds, open to whoever manages the shop too).
  for (const [kind, type] of [['shopframe', 'image/png'], ['giftsource', 'video/webm']] as const) {
    const res = await fetch(`${base}/api/app/upload?kind=${kind}`, { method: 'POST', headers: { ...ops, 'content-type': type }, body: ICON });
    assert.equal(res.status, 200, kind);
    assert.equal((await fetch(`${base}/api/app/upload?kind=${kind}`, { method: 'POST', headers: { ...ro, 'content-type': type }, body: ICON })).status, 403, `salt okunur ${kind}`);
  }
});

test('Mağaza › Oda arka planı: Mağaza yetkisiyle; ekleme, değiştirme, sıra, orijinale dönme ve iadeli silme uygulamaya aynen gider, denetime yazılır; resim roombgart olarak yüklenir', async () => {
  env.as('operations_manager', 'ops@test.local');
  env.as('finance_manager', 'fin@test.local');
  env.as('read_only', 'ro@test.local');
  const ops = await loginAs('ops@test.local');
  const fin = await loginAs('fin@test.local');
  const ro = await loginAs('ro@test.local');
  for (const [method, path, body] of [
    ['GET', '/api/app/room-bgs', undefined],
    ['POST', '/api/app/room-bgs', { section: 'paid', name: 'Mor Sahne', price: 500, days: 0, sale: true, art: 'x' }],
    ['POST', '/api/app/room-bgs', { section: 'free', name: 'Orman', minLevel: 3, sale: true, art: 'x' }],
    ['POST', '/api/app/room-bgs/update', { id: 'rb-neon', price: 0, days: 0, sale: true }],
    ['POST', '/api/app/room-bgs/reset', { id: 'rb-neon' }],
    ['POST', '/api/app/room-bgs/order', { section: 'paid', ids: ['rbg1', 'rb-neon'] }],
    ['POST', '/api/app/room-bgs/delete', { id: 'rbg1' }],
  ] as const) {
    for (const h of [ops, fin]) assert.equal((await call(method, path, body, h)).status, 200, `${path}`);
    assert.equal(seen.at(-1)!.path, path.replace('/api/app/', '/api/admin/'));
    if (body) assert.deepEqual(JSON.parse(seen.at(-1)!.body), body);
    assert.equal((await call(method, path, body, ro)).status, 403, `salt okunur: ${path}`);
  }
  assert.ok(env.db.get("SELECT 1 FROM audit_logs WHERE action = 'app.room-bgs.delete'"));
  // The picture: JPEG too, only with the shop's permission.
  for (const type of ['image/jpeg', 'image/png', 'image/webp']) {
    const res = await fetch(`${base}/api/app/upload?kind=roombgart`, { method: 'POST', headers: { ...ops, 'content-type': type }, body: ICON });
    assert.equal(res.status, 200, type);
  }
  assert.equal((await fetch(`${base}/api/app/upload?kind=roombgart`, { method: 'POST', headers: { ...ro, 'content-type': 'image/jpeg' }, body: ICON })).status, 403);
});

test('Seviyeler ve VIP: finans yöneticisinin yetkisiyle; kayıt ve sıfırlama denetim kaydına yazılır, önizleme yazılmaz', async () => {
  env.as('finance_manager', 'fin@test.local');
  env.as('operations_manager', 'ops@test.local');
  env.as('read_only', 'ro@test.local');
  const fin = await loginAs('fin@test.local');
  const ops = await loginAs('ops@test.local');
  const ro = await loginAs('ro@test.local');
  for (const [method, path, body] of [
    ['GET', '/api/app/levels', undefined],
    ['POST', '/api/app/levels/preview', { system: 'vip', doc: { levels: [{ level: 1, points: 600000, name: 'Bronz' }] } }],
    ['POST', '/api/app/levels/save', { system: 'noble', doc: { levels: [] }, rev: 3, confirm: true }],
    ['POST', '/api/app/levels/reset', { system: 'wealth', rev: 4, confirm: true }],
    ['GET', '/api/app/levels/drops?system=vip&limit=50', undefined],
  ] as const) {
    assert.equal((await call(method, path, body, fin)).status, 200, path);
    assert.equal(seen.at(-1)!.path, path.replace('/api/app/', '/api/admin/'));
    if (body) assert.deepEqual(JSON.parse(seen.at(-1)!.body), body);
    for (const h of [ops, ro]) assert.equal((await call(method, path, body, h)).status, 403, `yetkisiz: ${path}`);
  }
  assert.ok(env.db.get("SELECT 1 FROM audit_logs WHERE action = 'app.levels.save'"));
  assert.ok(env.db.get("SELECT 1 FROM audit_logs WHERE action = 'app.levels.reset'"));
  assert.ok(!env.db.get("SELECT 1 FROM audit_logs WHERE action = 'app.levels.preview'"), 'önizleme bir şey değiştirmez');
  // The app's refusal (a stale page, a confirm it asks for) comes back with its own sentence.
  refuse = { status: 409, error: 'Bu ayarı az önce başkası değiştirdi; sayfayı yenileyip tekrar dene' };
  try {
    const r = await call('POST', '/api/app/levels/save', { system: 'vip', doc: {}, rev: 1 }, fin);
    assert.deepEqual([r.status, r.json.error], [409, refuse.error]);
  } finally {
    refuse = null;
  }
});

test('Rütbe ayrıcalıkları: finans yöneticisinin yetkisiyle; kayıt, sıfırlama ve askıya alma denetim kaydına yazılır', async () => {
  env.as('finance_manager', 'fin@test.local');
  env.as('operations_manager', 'ops@test.local');
  env.as('read_only', 'ro@test.local');
  const fin = await loginAs('fin@test.local');
  const ops = await loginAs('ops@test.local');
  const ro = await loginAs('ro@test.local');
  const user = '6f1c2b8e-1d2a-4c3b-9e4f-5a6b7c8d9e0f';
  for (const [method, path, body] of [
    ['GET', '/api/app/ranks/privileges', undefined],
    ['POST', '/api/app/ranks/privileges/save', { doc: { privileges: { RANK_CHAT_BUBBLE: { enabled: false } } }, rev: 2, note: 'Deneme' }],
    ['POST', '/api/app/ranks/privileges/reset', { rev: 3 }],
    ['GET', '/api/app/ranks/privileges/versions?limit=30', undefined],
    ['GET', `/api/app/ranks/user?id=${user}`, undefined],
    ['POST', '/api/app/ranks/suspend', { userId: user, reason: 'Şikâyet inceleniyor' }],
    ['POST', '/api/app/ranks/unsuspend', { userId: user, reason: 'İnceleme bitti' }],
    ['POST', '/api/app/ranks/welcome/remove', { owner: user, reason: 'Kural dışı karşılama' }],
    ['GET', '/api/app/ranks/items', undefined],
    ['POST', '/api/app/ranks/items/save', { key: 'RANK_AVATAR_FRAME', tier: 3, sku: 'fr-gold' }],
  ] as const) {
    assert.equal((await call(method, path, body, fin)).status, 200, path);
    assert.equal(seen.at(-1)!.path, path.replace('/api/app/', '/api/admin/'));
    if (body) assert.deepEqual(JSON.parse(seen.at(-1)!.body), body);
    for (const h of [ops, ro]) assert.equal((await call(method, path, body, h)).status, 403, `yetkisiz: ${path}`);
  }
  for (const action of ['app.ranks.privileges.save', 'app.ranks.privileges.reset', 'app.ranks.suspend', 'app.ranks.unsuspend', 'app.ranks.welcome.remove', 'app.ranks.items.save']) {
    assert.ok(env.db.get('SELECT 1 FROM audit_logs WHERE action = ?', action), action);
  }
  // The app's refusal (a stale page, a fee the owners haven't decided) comes back with its own sentence.
  refuse = { status: 400, error: 'Özel oda arka planı: Ek jeton ücreti sahiplerin kararıyla açılır; o güne kadar 0 dışında bir değer kaydedilmez.' };
  try {
    const r = await call('POST', '/api/app/ranks/privileges/save', { doc: { privileges: {} }, rev: 1 }, fin);
    assert.deepEqual([r.status, r.json.error], [400, refuse.error]);
  } finally {
    refuse = null;
  }
});

test('Doğrulamalar: kullanıcı yetkisiyle (app.verify); karar ve sıfırlama denetim kaydına yazılır', async () => {
  env.as('operations_manager', 'ops@test.local');
  env.as('finance_manager', 'fin@test.local');
  env.as('read_only', 'ro@test.local');
  const ops = await loginAs('ops@test.local');
  const fin = await loginAs('fin@test.local');
  const ro = await loginAs('ro@test.local');
  const user = '6f1c2b8e-1d2a-4c3b-9e4f-5a6b7c8d9e0f';
  for (const [method, path, body] of [
    ['GET', '/api/app/verify?status=review', undefined],
    ['POST', '/api/app/verify/decide', { id: 7, approve: true, note: 'Fotoğraflar aynı kişi' }],
    ['POST', '/api/app/verify/decide', { id: 8, approve: false, note: 'Kadın değil' }],
    ['POST', '/api/app/verify/decide', { id: 9, approve: false, note: 'Erkek', setGender: 'Erkek' }],
    ['POST', '/api/app/verify/reset', { user, kind: 'face', note: 'Çalıntı fotoğraf' }],
  ] as const) {
    assert.equal((await call(method, path, body, ops)).status, 200, path);
    assert.equal(seen.at(-1)!.path, path.replace('/api/app/', '/api/admin/'));
    if (body) assert.deepEqual(JSON.parse(seen.at(-1)!.body), body);
    for (const h of [fin, ro]) assert.equal((await call(method, path, body, h)).status, 403, `yetkisiz: ${path}`);
  }
  assert.ok(env.db.get("SELECT 1 FROM audit_logs WHERE action = 'app.verify.decide'"));
  assert.ok(env.db.get("SELECT 1 FROM audit_logs WHERE action = 'app.verify.reset'"));
});

test('Seviye ve görev ödülleri: Seviyeler ve VIP yetkisiyle; ekleme ve kaldırma denetim kaydına yazılır', async () => {
  env.as('finance_manager', 'fin@test.local');
  env.as('operations_manager', 'ops@test.local');
  env.as('read_only', 'ro@test.local');
  const fin = await loginAs('fin@test.local');
  const ops = await loginAs('ops@test.local');
  const ro = await loginAs('ro@test.local');
  for (const [method, path, body] of [
    ['GET', '/api/app/level-rewards', undefined],
    ['POST', '/api/app/level-rewards', { system: 'vip', level: 5, sku: 'fr-neon', days: 30 }],
    ['POST', '/api/app/level-rewards/delete', { id: 7 }],
    ['POST', '/api/app/level-rewards/update', { id: 7, level: 6, days: 0 }],
    ['GET', '/api/app/task-rewards', undefined],
    ['POST', '/api/app/task-rewards', { task: 'call', sku: 'bb-candy', days: 1 }],
    ['POST', '/api/app/task-rewards/delete', { id: 3 }],
  ] as const) {
    assert.equal((await call(method, path, body, fin)).status, 200, path);
    assert.equal(seen.at(-1)!.path, path.replace('/api/app/', '/api/admin/'));
    if (body) assert.deepEqual(JSON.parse(seen.at(-1)!.body), body);
    for (const h of [ops, ro]) assert.equal((await call(method, path, body, h)).status, 403, `yetkisiz: ${path}`);
  }
  assert.ok(env.db.get("SELECT 1 FROM audit_logs WHERE action = 'app.level-rewards'"));
  assert.ok(env.db.get("SELECT 1 FROM audit_logs WHERE action = 'app.level-rewards.delete'"));
  assert.ok(env.db.get("SELECT 1 FROM audit_logs WHERE action = 'app.task-rewards'"));
});

test('kaldırılan oyunlar: Şanslı ve Lucky yetkileri her rolden, Lucky tabloları ve uyarısı veritabanından kalkar', () => {
  const { db } = setup();
  // A database from before 016 and 017: roles with the retired permissions, the Lucky tables, its alert and an approval.
  db.run("INSERT INTO roles (key, name, scope, permissions) VALUES ('eski', 'Eski ekip', 'platform', '[\"app.gifts\",\"app.lucky\",\"lucky.view\",\"lucky.edit\",\"app.rocket\"]')");
  db.run("UPDATE roles SET permissions = json_insert(permissions, '$[#]', 'app.lucky', '$[#]', 'lucky.view') WHERE key = 'finance_manager'");
  for (const t of ['lucky_gift_configurations', 'lucky_gift_config_versions', 'lucky_gift_results']) db.run(`CREATE TABLE ${t} (id INTEGER PRIMARY KEY)`);
  const rule = db.run("INSERT INTO alert_rules (kind, name, params, severity) VALUES ('lucky_reserve', 'Lucky ödül rezervi', '{}', 'warning')").id;
  db.run("INSERT INTO alerts (rule_id, kind, severity, message, ref, dedupe_key) VALUES (?, 'lucky_reserve', 'warning', 'rezerv', 'lucky:CLOVER', 'k1')", rule);
  db.run("INSERT INTO alerts (kind, severity, message, ref, dedupe_key) VALUES ('unusual_coin_movement', 'warning', 'sapma', 'lucky:CLOVER', 'k2')");
  db.run("INSERT INTO alerts (kind, severity, message, ref, dedupe_key) VALUES ('unusual_coin_movement', 'warning', 'büyük', 'wallet:1', 'k3')");
  const admin = db.value<number>("SELECT id FROM users WHERE email = 'admin@test.local'")!;
  db.run("INSERT INTO approvals (action, entity, entity_id, payload, summary, requested_by) VALUES ('lucky.activate', 'lucky_gift_config_versions', '1', '{}', 'CLOVER v2', ?)", admin);
  // 024 (Şanslı hediye ayarı back, 11 Dec 2026) runs after them: app.lucky only to finance_manager, once.
  db.run("DELETE FROM schema_migrations WHERE name IN ('016_remove_lucky_permissions.sql', '017_drop_lucky_gift.sql', '024_app_lucky_permission.sql')");
  db.migrate();
  assert.deepEqual(JSON.parse(db.value<string>("SELECT permissions FROM roles WHERE key = 'eski'")!), ['app.gifts', 'app.rocket']);
  for (const r of db.all<{ key: string; permissions: string }>('SELECT key, permissions FROM roles')) {
    const perms = JSON.parse(r.permissions) as string[];
    assert.ok(!perms.some((p) => p.startsWith('lucky.')), r.key);
    if (r.key !== 'finance_manager' && r.key !== 'super_admin') assert.ok(!perms.includes('app.lucky'), r.key);
  }
  const fin: string[] = JSON.parse(db.value<string>("SELECT permissions FROM roles WHERE key = 'finance_manager'")!);
  assert.ok(fin.includes('app.rocket'));
  assert.equal(fin.filter((p) => p === 'app.lucky').length, 1);
  assert.deepEqual(db.all("SELECT name FROM sqlite_master WHERE name LIKE 'lucky%'"), []);
  assert.equal(db.value('SELECT COUNT(*) FROM alert_rules WHERE kind = ?', 'lucky_reserve'), 0);
  assert.deepEqual(db.all('SELECT dedupe_key FROM alerts ORDER BY id').map((a) => a.dedupe_key), ['k3']);
  assert.equal(db.value("SELECT status FROM approvals WHERE action = 'lucky.activate'"), 'cancelled');
});

test('Dans Pisti: kendi yetkisiyle (app.dance); şarkının adresi kayıt için aynen, dinlemek için bu sunucudan; ekleme ve kaldırma denetim kaydına yazılır', async () => {
  env.as('operations_manager', 'ops@test.local');
  env.as('finance_manager', 'fin@test.local');
  env.as('read_only', 'ro@test.local');
  env.as('moderator', 'dance-mod@test.local');
  const ops = await loginAs('ops@test.local');
  const fin = await loginAs('fin@test.local');
  const none = [await loginAs('ro@test.local'), await loginAs('dance-mod@test.local')];
  const song = { title: 'Yeni Parça', artist: '', url: `${appBase}/api/media/f/dancemusic/u1/new`, seconds: 96, size: 3000, bpm: 100.5, beatMs: 250, enabled: false, note: 'Besteciyle 12.11.2026 sözleşmesi' };
  for (const [method, path, body] of [
    ['GET', '/api/app/dance', undefined],
    ['POST', '/api/app/dance/track', song],
    ['POST', '/api/app/dance/track', { id: '1', title: 'Gece', artist: 'Similar Club', enabled: false }],
    ['POST', '/api/app/dance/track/remove', { id: '7', note: 'Sözleşme bitti' }],
  ] as const) {
    for (const h of [ops, fin]) {
      assert.equal((await call(method, path, body, h)).status, 200, path);
      assert.equal(seen.at(-1)!.path, path.replace('/api/app/', '/api/admin/'));
      // What the page sends reaches the app as it is: the file's address is the app's own.
      if (body) assert.deepEqual(JSON.parse(seen.at(-1)!.body), body);
    }
    const before = seen.length;
    for (const h of none) assert.equal((await call(method, path, body, h)).status, 403, `yetkisiz: ${path}`);
    assert.equal((await call(method, path, body)).status, 401, `oturumsuz: ${path}`);
    assert.equal(seen.length, before, 'yetkisiz istek uygulamaya gitmez');
  }
  // The address a save sends back is the app's, the one played is this server's (its files and its own songs alike).
  const list = (await call('GET', '/api/app/dance', undefined, ops)).json;
  assert.deepEqual(list.tracks.map((t: any) => [t.url, t.play]), [
    [`${appBase}/api/fx/d/gece-isiklari.mp3?v=0123456789ab`, '/api/app/fx/d/gece-isiklari.mp3?v=0123456789ab'],
    [`${appBase}/api/media/f/dancemusic/u1/sarki.mp3`, '/api/app/media/f/dancemusic/u1/sarki.mp3'],
  ]);
  assert.deepEqual([list.on, list.floors, list.limits.bpmMax], [false, 2, 180]);
  assert.equal((await call('POST', '/api/app/dance/track', song, ops)).json.track.play, '/api/app/media/f/dancemusic/u1/new');
  // An odd answer is passed on as it is, never a crash.
  assert.deepEqual([withPlay(null), withPlay({ tracks: [null, { url: 5 }] }), withPlay({ removed: true })], [null, { tracks: [null, { url: 5, play: null }] }, { removed: true }]);
  // Listening, in parts too (the player jumps in the song).
  for (const t of list.tracks) {
    const part = await fetch(base + t.play, { headers: { ...ops, range: 'bytes=0-99' } });
    assert.deepEqual([part.status, (await part.arrayBuffer()).byteLength], [206, 100], t.title);
  }
  assert.equal((await fetch(base + list.tracks[0].play, { headers: none[0] })).status, 403);
  // Why (the right, the removal's reason) stays in this panel's audit log.
  const rows = env.db.all<{ action: string }>("SELECT * FROM audit_logs WHERE action LIKE 'app.dance%'");
  assert.deepEqual([...new Set(rows.map((x) => x.action))].sort(), ['app.dance.track', 'app.dance.track.remove']);
  for (const why of ['Besteciyle 12.11.2026 sözleşmesi', 'Sözleşme bitti']) assert.ok(rows.some((x) => JSON.stringify(x).includes(why)), why);
  // The app's refusal comes back with its own sentence.
  refuse = { status: 409, error: 'Uygulamayla gelen parça silinmez; kapatabilirsiniz' };
  try {
    const r = await call('POST', '/api/app/dance/track/remove', { id: '1', note: 'x' }, ops);
    assert.deepEqual([r.status, r.json.error], [409, refuse.error]);
  } finally {
    refuse = null;
  }
});

test('Dans Pisti: şarkı yükleme (dancemusic) yalnız app.dance ile; dosya olduğu gibi depoya gider', async () => {
  env.as('operations_manager', 'ops@test.local');
  env.as('read_only', 'ro@test.local');
  const ops = await loginAs('ops@test.local');
  const ro = await loginAs('ro@test.local');
  const up = (h: Record<string, string>) => fetch(`${base}/api/app/upload?kind=dancemusic`, { method: 'POST', headers: { ...h, 'content-type': 'audio/mpeg' }, body: ICON });
  const res = await up(ops);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { url: `${appBase}/api/media/f/dancemusic/u1/new` });
  assert.deepEqual(JSON.parse(seen.at(-1)!.body), { kind: 'dancemusic', contentType: 'audio/mpeg', size: ICON.length });
  const got = stored.get('dancemusic-1')!;
  assert.ok(got.body.equals(ICON) && got.type === 'audio/mpeg' && !got.chunked);
  assert.equal((await up(ro)).status, 403);
  assert.equal((await up({})).status, 401);
});

test('daha önce kurulmuş rollere yeni yetki bir kez eklenir', () => {
  const { db } = setup();
  const ADDED: Record<string, string[]> = {
    finance_manager: ['app.gifts', 'app.emojis', 'app.shop', 'app.levels', 'app.withdrawals', 'app.payouts', 'app.refunds', 'app.lucky', 'app.rocket', 'app.settings', 'app.reports', 'app.agencies', 'app.agency_ledger', 'app.host_bonus', 'app.ranks', 'app.dance', 'app.calendar'],
    operations_manager: ['app.gifts', 'app.emojis', 'app.shop', 'app.dance', 'app.calendar', 'app.reports', 'app.users', 'app.complaints', 'app.support', 'app.notices', 'app.events'],
  };
  // A database made before 002–006, 008, 009, 010, 013, 014 and 021: the roles without the app permissions.
  for (const [key, list] of Object.entries(ADDED)) {
    const perms: string[] = JSON.parse(db.value<string>('SELECT permissions FROM roles WHERE key = ?', key)!);
    db.run('UPDATE roles SET permissions = ? WHERE key = ?', JSON.stringify(perms.filter((p) => !list.includes(p))), key);
  }
  db.run(
    "DELETE FROM schema_migrations WHERE name IN ('002_app_permissions.sql', '003_app_finance_permissions.sql', '004_app_operations_permissions.sql', '005_app_agency_permissions.sql', '006_app_emoji_permissions.sql', '008_app_levels_permissions.sql', '009_app_shop_permissions.sql', '010_app_rocket_permissions.sql', '013_app_host_bonus_permission.sql', '014_app_ranks_permission.sql', '021_app_dance_permission.sql', '023_app_calendar_permission.sql', '024_app_lucky_permission.sql')",
  );
  db.migrate();
  db.migrate();
  for (const [key, list] of Object.entries(ADDED)) {
    const perms: string[] = JSON.parse(db.value<string>('SELECT permissions FROM roles WHERE key = ?', key)!);
    for (const p of list) assert.equal(perms.filter((x) => x === p).length, 1, `${key} ${p}`);
    // What the role had stays.
    assert.ok(perms.includes('dashboard.view'), key);
  }
  const ro: string[] = JSON.parse(db.value<string>("SELECT permissions FROM roles WHERE key = 'read_only'")!);
  assert.ok(!ro.some((p) => p.startsWith('app.')));
  const ops: string[] = JSON.parse(db.value<string>("SELECT permissions FROM roles WHERE key = 'operations_manager'")!);
  assert.ok(!ops.includes('app.withdrawals') && !ops.includes('app.settings') && !ops.includes('app.agencies') && !ops.includes('app.agency_ledger'));
  const fin: string[] = JSON.parse(db.value<string>("SELECT permissions FROM roles WHERE key = 'finance_manager'")!);
  assert.ok(!fin.includes('app.users') && !fin.includes('app.support'));
  const mod: string[] = JSON.parse(db.value<string>("SELECT permissions FROM roles WHERE key = 'moderator'")!);
  assert.ok(!mod.includes('app.dance'));
});

test('API oyunları: yalnız app.games yetkisiyle (hiçbir rolde hazır değil); değişiklikler denetim kaydına yazılır', async () => {
  const admin = await loginAs('admin@test.local');
  env.as('operations_manager', 'ops@test.local');
  env.as('finance_manager', 'fin@test.local');
  env.as('read_only', 'ro@test.local');
  const others = [await loginAs('ops@test.local'), await loginAs('fin@test.local'), await loginAs('ro@test.local')];
  for (const [method, path, body] of [
    ['GET', '/api/app/games', undefined],
    ['POST', '/api/app/games/provider', { id: 'acme', name: 'Acme', launchUrl: 'https://acme.test/ac?token={token}', money: false, status: 'off' }],
    ['POST', '/api/app/games/provider/secret', { id: 'acme' }],
    ['POST', '/api/app/games/game', { id: 'acme-bulmaca', provider: 'acme', code: 'p1', name: 'Bulmaca', chance: false, status: 'staff', confirm: true, note: 'Avukat onayı var' }],
    ['GET', '/api/app/games/report', undefined],
  ] as const) {
    assert.equal((await call(method, path, body, admin)).status, 200, path);
    assert.equal(seen.at(-1)!.path, path.replace('/api/app/', '/api/admin/'));
    if (body) assert.deepEqual(JSON.parse(seen.at(-1)!.body), body);
    for (const h of others) assert.equal((await call(method, path, body, h)).status, 403, `yetkisiz: ${path}`);
  }
  assert.ok(env.db.get("SELECT 1 FROM audit_logs WHERE action = 'app.games.provider'"));
  assert.ok(env.db.get("SELECT 1 FROM audit_logs WHERE action = 'app.games.provider.secret'"));
  assert.ok(env.db.get("SELECT 1 FROM audit_logs WHERE action = 'app.games.game'"));
});

test('Ana sayfa › Canlı: bağlı kişi, oda, ses, görüntülü arama ve sunucu uygulamadan gelir', async () => {
  env.as('read_only', 'ro-canli@test.local');
  const ro = await loginAs('ro-canli@test.local');
  const r = await call('GET', '/api/dashboard/live', undefined, ro);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const m = r.json.metrics;
  assert.deepEqual(
    [m.connected_users.value, m.active_rooms.value, m.active_voice_connections.value, m.active_video_calls.value, m.server_resources.value],
    [37, 4, 21, 3, 'İşlemci %18 · Bellek %41 · Disk %24'],
  );
  assert.ok(['connected_users', 'active_rooms', 'active_voice_connections', 'active_video_calls', 'server_resources'].every((k) => m[k].available));
  assert.match(m.active_voice_connections.source, /9 mikrofon açık/);
  assert.match(m.active_video_calls.source, /sesli arama: 2/);
  assert.equal(r.json.app_as_of, '2026-12-10T10:00:00.000Z');
  assert.ok(seen.some((x) => x.path === '/api/admin/live-now' && x.key === KEY), 'panelin anahtarıyla sorulur');
});
