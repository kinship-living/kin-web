# kin-web

huxley's web pages outside WordPress: their sources, tests and deploys.

| Address | What | Built for |
| --- | --- | --- |
| `https://thehuxley.app/friend-vouch/#<token>` | the vouch form | kin-prod |
| `https://thehuxley.app/friend-vouch/withdraw/#<key>` | the withdrawal page | kin-prod |
| `https://thehuxley.app/.well-known/` | the app-association files, which let the app use the domain's passkeys | every build |
| `https://kinship-living.github.io/kin-web/vouch/#<token>` | the vouch form | kin-devel |
| `https://kinship-living.github.io/kin-web/vouch/withdraw/#<key>` | the withdrawal page | kin-devel |

Invitations already sent link to these addresses, so they can't change. Older development builds link to
`vouch/v#<token>`, which `vouch/v.html` answers.

| Path | What |
| --- | --- |
| `vouch/` | the vouch form and the withdrawal page |
| `app/` | the app-association files |
| `style.css`, `brand/` | styling, fonts and the logo |
| `environments.json` | each environment's API address and publishable key |
| `site.mjs` | reads `environments.json`, and writes the security policy each page carries |
| `wordpress.mjs` | builds what thehuxley.app serves into `_wordpress/` |
| `pages.mjs` | builds the GitHub Pages layout into `_pages/` |
| `test/` | unit and build checks (`npm test`) and browser tests (`npm run e2e`) |

This repository is public. `environments.json` holds publishable keys only, which every app build ships. Secrets live in
the repository's settings.

## Build and test

Node comes from [mise](https://mise.jdx.dev) (`.mise.toml`).

```bash
npm ci
npm run typecheck
npm test                                   # rules, and what each build ships
npx playwright install chromium webkit     # once
npm run e2e                                # both browsers, against a stand-in for the API
npm run build                              # _wordpress/ for kin-prod, _pages/ for kin-devel
```

`npm run e2e` drives the form in Chromium and in WebKit as an iPhone, the engine of the in-app browsers a text link opens
on iOS. It covers a vouch from the reasons to the withdrawal, used and wrong links, the five-reason limit, every check the
form makes itself, and a submission whose answer is lost and then retried or reloaded. It serves the form as the WordPress
host does and as GitHub Pages does. axe checks each screen against WCAG 2.2 AA. `test/stub.mjs` answers in place of the API.

To try the form against kin-baas's local stack:

```bash
KIN_ENV=local node vouch/build.mjs
node test/serve.mjs vouch/dist 54530 /friend-vouch/   # http://127.0.0.1:54530/friend-vouch/#<token>
```

## Deploys

Merging to `main` publishes both sites, unless only Markdown changed. Each workflow builds from source, runs `npm test`
and deploys that build. Neither runs for a pull request, and both refuse any branch but `main`.

`pages` deploys `_pages/` to GitHub Pages. It holds test data only.

`wordpress` uploads `_wordpress/` to thehuxley.app's WordPress host over SFTP, into `friend-vouch/` and `.well-known/`,
then checks what the site serves. It deletes nothing, so a page the CDN still holds keeps finding the files it names. It
needs the secrets `WORDPRESS_SFTP_HOST`, `WORDPRESS_SFTP_USER`, `WORDPRESS_SFTP_PASSWORD` and
`WORDPRESS_SFTP_KNOWN_HOSTS`, and the variable `WORDPRESS_SFTP_ROOT` (see the top of `.github/workflows/wordpress.yml`).

The host's CDN keeps every file for a month. After a change to a page or an association file, the workflow's check fails
until the cache is flushed: GoDaddy, Managed WordPress, Settings, Flush Cache. Then run the workflow again. Scripts and the
stylesheet are named by their content, so a new build never reuses an old name.

Nothing here may upload a `delete-account/` folder. `https://thehuxley.app/delete-account/` is a WordPress page, and nginx
would serve the folder in its place.

## The vouch form

The form is plain files beside WordPress, never a WordPress page: the WordPress pages run analytics, which could read a
link's token and a friend's answers. The token lives in the URL fragment, which browsers never send to a server. The form
keeps a link's draft in `sessionStorage` under the token's SHA-256, never the token, and its links to the WordPress pages
open a new tab.

The form calls three anonymous functions with the environment's publishable key and nothing else. Neither host lets us set
headers, so each page carries its Content-Security-Policy and `no-referrer` in `<meta>` tags. The policy admits only the
site's own files and the environment's API.

## Passkeys

Passkeys belong to the domain `thehuxley.app`, and the app may use them because `https://thehuxley.app/.well-known/` lists
it: `apple-app-site-association` by team and bundle id, `assetlinks.json` by package and signing certificate. The files
grant passkeys alone; app links would claim WordPress's pages for the app. Both must answer 200 with no redirect. iPhones
read Apple's copy:

```bash
curl -sSi https://thehuxley.app/.well-known/apple-app-site-association
curl -sSi https://thehuxley.app/.well-known/assetlinks.json
curl -sSi https://app-site-association.cdn-apple.com/a/v1/thehuxley.app
```

### Adding an Android signing certificate

kin-baas accepts a passkey from an Android app only from the origins its production settings list
(`passkey_android_origins`), one for each certificate in `app/well-known.json`: the one EAS signs builds with and the
three Google Play signs installs with (Play Console, App signing).

1. Add the certificate's origin in kin-baas and apply it there.
2. Add the fingerprint to `app/well-known.json` here, and the origin to the list in `test/built.test.ts`. The test fails
   until the two agree, and prints the origin.

## What kin-baas checks

The server is kin-baas, which is private, so nothing here reads it. kin-baas's CI reads this repository's `main` instead,
and fails when:

- a request or answer in `test/api.json`, which the browser tests run on, doesn't fit the server's contract
- `vouch/src/refusals.json` differs from the contract's copy
- `app/well-known.json` lists a certificate whose passkey origin kin-baas doesn't accept

`test/stub.mjs` refuses any call whose parameters differ from `test/api.json`. `vouch/src/contract.ts` holds the same shapes
as types, and `test/unit.test.ts` holds it to `test/api.json`. When one of the first two
changes, merge it here first: kin-baas's CI passes once `main` here has it.
