<div align="center">

# TalentDesk

**The recruitment workspace: read CVs, screen applicants and bring new hires on board, with an AI assistant beside you.**

![Angular](https://img.shields.io/badge/Angular-21-DD0031?logo=angular&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind%20CSS-4-06B6D4?logo=tailwindcss&logoColor=white)
![Tests](https://img.shields.io/badge/Tests-Vitest-6E9F18?logo=vitest&logoColor=white)
![i18n](https://img.shields.io/badge/Languages-English%20%7C%20Arabic-0A66C2)
![nginx](https://img.shields.io/badge/Served%20by-nginx-009639?logo=nginx&logoColor=white)

[Screens](#screens) · [Features](#features) · [Quick start](#quick-start) · [Architecture](#architecture) · [Configuration](#configuration) · [Deployment](#deployment) · [API](https://github.com/Sarib110/Talent-Desk-Backend)

<img src="docs/screenshots/overview.jpg" alt="Overview: CVs to check, applicants to screen and review, new hires and the next two weeks" width="900">

</div>

## Screens

Every screen is built around one question: **what needs me now?** All names and records below are sample data.

### A job and its applicants

Folder tabs follow the work (to screen, with the reviewer, decided). The list groups people by what stands out, and the panel beside it sums up the one you picked.

<img src="docs/screenshots/job.jpg" alt="Job page: applicants grouped by what needs checking, with a summary of the selected person" width="900">

### One applicant

What to check on the left, the document or requirement in the middle, what was found on the right, and your verdict always at the bottom.

<img src="docs/screenshots/applicant.jpg" alt="Applicant page: checklist, requirements table and verdict bar" width="900">

### Arabic and dark mode

The whole app mirrors for right-to-left and has light and dark themes.

<img src="docs/screenshots/overview-arabic-dark.jpg" alt="The overview in Arabic, right to left, in dark mode" width="900">

### Sign in

<img src="docs/screenshots/sign-in.jpg" alt="Sign-in page" width="900">

## Features

| Area | What recruiters can do |
| --- | --- |
| **Overview** | See who is waiting at each step, what is urgent (late new hires, sent-back verdicts, closing adverts) and the next two weeks. |
| **General hiring** | Upload CV batches, define positions, compare candidates and review AI scores with their evidence. |
| **Local hiring** | Browse adverts and jobs from Oracle, screen applicants, check documents with highlighted findings and send verdicts for review. |
| **Onboarding** | Follow each new hire's documents and resolve differences between them. |
| **Team** | Manage admins, screeners, reviewers and viewers and what each can see. Actions a person may not take are hidden. |
| **Assistant** | A copilot and a per-page chat that understand the current screen, answer questions and propose edits you apply or discard, by text or voice. |
| **Everywhere** | English and Arabic, light and dark, phone to desktop, a PDF viewer with highlights. |

## Quick start

**You need:** Node.js 20.19+, 22.12+ or 24, and a running [TalentDesk API](https://github.com/Sarib110/Talent-Desk-Backend#quick-start). The API's quick start runs on your machine with sample data and no cloud account.

```bash
npm ci
npm start
```

Open `http://localhost:4200`. The development build calls the API at `http://localhost:8080`.

There are no default accounts. Make the first admin's one-time link from the API's command line with `python -m talentdesk.invite you@example.com`, open it and choose a password.

### Commands

| Command | What it does |
| --- | --- |
| `npm start` | Development server with live reload |
| `npm test` | Unit tests (Vitest) |
| `npm run build` | Production build into `dist/talentdesk/` |
| `npm run build -- --configuration embedded` | Build for the company portal |

## Architecture

A standalone Angular app: standalone components, signals for state, zoneless change detection, and no UI library beyond a small shared kit.

```mermaid
flowchart LR
    subgraph HOST["Where it runs"]
        direction TB
        SA["Standalone<br/>browser"]
        PT["Company portal<br/>embedded build"]
    end

    subgraph APP["TalentDesk web app"]
        direction TB
        L["Layouts<br/>top band · navigation"]
        PG["Pages<br/>overview · general hiring · local hiring · onboarding"]
        CP["Shared components<br/>file viewer · talk · decision · team · UI kit"]
        SV["Services<br/>API · session · talk · translation · theme"]
        L --> PG --> CP
        PG --> SV
        CP --> SV
    end

    API["TalentDesk API<br/>/api"]

    SA --> L
    PT -- "portal context and token" --> SV
    SV -- "HTTPS" --> API

    classDef host fill:#F1F5F9,stroke:#64748B,color:#0F172A
    classDef app fill:#EEF2FF,stroke:#6366F1,color:#1E1B4B
    classDef api fill:#ECFDF5,stroke:#10B981,color:#064E3B
    class SA,PT host
    class L,PG,CP,SV app
    class API api
```

### Routes

| Path | Screen |
| --- | --- |
| `/home` | Overview |
| `/cv-extraction` | CV batches, then `/:id` for one batch, `/:id/positions/:positionId` and `/:id/review` |
| `/local-hiring` | Adverts and jobs, with `/create`, `/advert/:advertKey` and `/team` |
| `/local-hiring/:id` | A job, then `/applicant/:applicantId` for one person |
| `/onboarding` | New hires, then `/:id` for one |
| `/login`, `/set-password` | Sign in, and choose a password from a one-time link |

### Project structure

```text
src/
├── app/
│   ├── layout/          Top band, navigation, page header
│   ├── pages/
│   │   ├── home/            Overview
│   │   ├── cv-extraction/   Batches, positions, review
│   │   ├── local-hiring/    Jobs, adverts, applicants, team
│   │   ├── onboarding/
│   │   ├── sign-in/         Sign in and set password
│   │   └── lockdown/        Access blocked (portal only)
│   ├── components/      File viewer, PDF highlights, talk, Oracle decision,
│   │                    hiring team, shared UI
│   ├── services/        API client, session, auth guard, talk, translation, theme,
│   │                    portal integration
│   ├── pipes/
│   └── utils/
├── environments/        development · production · embedded
├── styles.css           Global styles and theme colours
└── ui.css               The shared kit (the td-* classes)
public/
└── locales/             en.json · ar.json
nginx.conf               Production web server config
```

## Configuration

| File | Build | Used for |
| --- | --- | --- |
| `src/environments/environment.ts` | development | Local work |
| `src/environments/environment.prod.ts` | production | Standalone deployment |
| `src/environments/environment.embedded.ts` | embedded | Inside the company portal |

| Setting | Purpose |
| --- | --- |
| `baseUrl` | Address of the API. Empty means the same origin as the web app |
| `apiPrefix` | API path prefix, `/api` |

`public/runtime-config.js` is read when the page loads, so it changes without a rebuild. Set `AI_PROVIDER` there to `'gemini'` (default) or `'copilot'` to pick the assistant's name and icon.

### Signing in

People sign in with email and password. An admin adds them on the Team page and sends them the one-time link it shows. The session is an HTTP-only cookie set by the API, so the page never holds a token. If the API is on another origin, it must share the site (for example `app.example.com` and `api.example.com`) and list the web app in `CORS_ORIGINS`.

### Portal embedding

The embedded build registers `window.__agentBootstrap_talentdesk(container)`. Register the agent in the portal with the key `talentdesk`; the portal provides the user, the token and the API address.

### Translations

All text lives in `public/locales/en.json` and `ar.json`. Add every new key to both.

## Deployment

```bash
docker build -t talentdesk-web .                 # or: --build-arg CONFIGURATION=embedded
docker run -p 4200:8080 talentdesk-web
```

The image serves the build with nginx on port 8080. The production build calls `/api` on its own origin, and the included `nginx.conf` only serves files, so either put a reverse proxy in front that sends `/api` to the API, or add this to `nginx.conf` with your API's address:

```nginx
location ^~ /api/ {
    proxy_pass http://talentdesk-api:8080;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    client_max_body_size 100m;     # CV and document uploads
    proxy_read_timeout 300s;       # AI reads can take minutes
}
```

To call an API on another origin instead, set `baseUrl` in `environment.prod.ts` and build again. Serve both over HTTPS in production.

## Related

- [Talent-Desk-Backend](https://github.com/Sarib110/Talent-Desk-Backend): the FastAPI service, built with Hexagonal Architecture.
