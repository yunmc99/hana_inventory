const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const page = (body: string) => `<!doctype html>
<html lang="ko">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>비밀번호 새로 만들기</title>
<style>
  body { margin: 0; background: #DDECF3; color: #1D2B2A; font: 18px/1.6 system-ui, sans-serif; }
  main { max-width: 26rem; margin: 0 auto; padding: 3rem 1.25rem; }
  h1 { font-size: 1.6rem; margin: 0 0 1.5rem; }
  label { display: block; margin: 0 0 1.1rem; font-weight: 600; }
  input { display: block; box-sizing: border-box; width: 100%; min-height: 3.25rem; margin-top: .35rem; padding: 0 1rem;
    border: 2px solid #586866; border-radius: .9rem; background: #fff; color: inherit; font: inherit; }
  button { width: 100%; min-height: 3.5rem; border: 0; border-radius: 1.75rem; background: #C22F18; color: #fff; font: inherit; font-weight: 700; }
  :focus-visible { outline: 3px solid #1F5E8C; outline-offset: 2px; }
  [role=alert] { padding: .8rem 1rem; border-radius: .9rem; background: #FBE6E1; color: #A3230F; }
</style>
<main>${body}</main>
</html>`;

export const formPage = (token: string, error = '') =>
  page(`<h1>새 비밀번호 만들기</h1>
${error ? `<p role="alert">${escape(error)}</p>` : ''}
<form method="post" action="/reset">
<input type="hidden" name="token" value="${escape(token)}">
<label>새 비밀번호 <input type="password" name="password" autocomplete="new-password" required></label>
<label>한 번 더 <input type="password" name="again" autocomplete="new-password" required></label>
<button>바꾸기</button>
</form>`);

export const donePage = () => page('<h1>비밀번호를 바꿨어요</h1><p>앱으로 돌아가서 새 비밀번호로 로그인해 주세요. 모든 휴대폰에서 다시 로그인해야 해요.</p>');

export const deadPage = () => page('<h1>링크가 끝났거나 이미 썼어요.</h1><p>앱의 로그인 화면에서 "비밀번호를 잊었어요"를 눌러 다시 보내 주세요.</p>');
