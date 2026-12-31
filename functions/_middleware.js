// functions/_middleware.js — 학습지 저장소(science-notes-gN)용 정답 잠금 (2026-12-31)
//
// 이 저장소는 Cloudflare Pages 프로젝트로 올라가고, 선생님과 학생은 https://jaeverse.com/science-notes-gN/... 로 본다.
// Cloudflare 가 주는 pages.dev 주소로 바로 들어와도 정답이 열리지 않게 여기서 한 번 더 막는다.
//   - 학생용(basic·hw-blank): 누구에게나 열림
//   - 정답(basic-teacher·hw-full)과 이름을 모르는 학습지 파일: 선생님 로그인 증표가 있을 때만
//   - 그 밖의 파일(README 등): 없는 주소로 답함
// 증표는 jaeverse.com 의 functions/science-notes-gN/[[path]].js 가 authorization 으로 넘겨준다.
// 증표가 진짜인지는 Firestore(firestore.rules 의 선생님 확인)가 판단한다. 이메일이나 비밀 값은 적지 않는다.

const PROJECT = 'science-class-bce29';
const OPEN_SHEET = /^\/notes\/[a-z]+-\d+\/(basic|hw-blank)(-\d+)?(\.(html|pdf|jpg))?$/;
const okTokens = new Map();

function readToken(token) {
  try {
    const v = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    if (v.aud !== PROJECT || !/^[\w-]{1,128}$/.test(v.user_id) || !(v.exp * 1000 > Date.now())) return null;
    return { uid: v.user_id };
  } catch (e) { return null; }
}

async function isTeacher(token) {
  const t = token && token.length < 3900 && /^[\w-]+\.[\w-]+\.[\w-]+$/.test(token) ? readToken(token) : null;
  if (!t) return false;
  if (okTokens.has(token)) return true;
  try {
    const path = '/documents/teachers/' + t.uid + '/gate/check';
    const r = await fetch('https://firestore.googleapis.com/v1/projects/' + PROJECT + '/databases/(default)' + path,
      { headers: { authorization: 'Bearer ' + token } });
    const body = await r.text();
    if (r.status === 200 || (r.status === 404 && body.indexOf(path) !== -1)) {
      if (okTokens.size > 100) okTokens.clear();
      okTokens.set(token, 1);
      return true;
    }
  } catch (e) { /* 확인하지 못하면 열지 않는다 */ }
  return false;
}

function no(status, text) {
  return new Response(text, { status: status, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'private, no-store', 'x-robots-tag': 'noindex' } });
}

export async function onRequest(context) {
  const req = context.request;
  const p = new URL(req.url).pathname;
  if (req.method !== 'GET' && req.method !== 'HEAD') return no(405, 'Method Not Allowed');
  if (OPEN_SHEET.test(p)) return context.next();
  let q = p;
  try { q = decodeURIComponent(p); } catch (e) { /* 깨진 주소는 그대로 본다 */ }
  if (!/^\/+notes\/+./i.test(q)) return no(404, 'Not Found');
  const token = (req.headers.get('authorization') || '').replace(/^Bearer /, '');
  if (!await isTeacher(token)) return no(401, '선생님만 볼 수 있어요.');
  const res = await context.next();
  const h = new Headers(res.headers);
  h.set('cache-control', 'private, no-store');
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
}
