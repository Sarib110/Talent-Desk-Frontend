<div align="center">

# TalentDesk

**The recruitment workspace: read CVs, screen applicants and onboard candidates with an AI assistant at your side.**

![Angular](https://img.shields.io/badge/Angular-21-DD0031?logo=angular&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind%20CSS-4-06B6D4?logo=tailwindcss&logoColor=white)
![RxJS](https://img.shields.io/badge/RxJS-7.8-B7178C?logo=reactivex&logoColor=white)
![nginx](https://img.shields.io/badge/Served%20by-nginx-009639?logo=nginx&logoColor=white)
![i18n](https://img.shields.io/badge/Languages-English%20%7C%20Arabic-0A66C2)

[Features](#features) · [Architecture](#architecture) · [Project structure](#project-structure) · [Getting started](#getting-started) · [Configuration](#configuration) · [Build and deploy](#build-and-deploy)

</div>

---

## Overview

TalentDesk is the web app recruiters work in every day. It talks to the [TalentDesk API](https://github.com/Sarib110/Talent-Desk-Backend) and runs on its own or embedded inside the company portal.

## Features

| Area | What recruiters can do |
| --- | --- |
| **Home** | See open work at a glance: batches, jobs, applicants waiting for screening or review. |
| **CV extraction** | Upload CV batches, define positions, compare candidates side by side and review AI scores with evidence. |
| **Local hiring** | Browse jobs and adverts synced from Oracle, screen applicants, check documents with highlighted findings, and send decisions back to Oracle. |
| **Hiring team** | Manage admins, screeners, reviewers and viewers and the jobs each one can see. Actions a person may not do are hidden. |
| **Onboarding** | Track candidate documents and resolve differences between documents. |
| **Assistant** | A floating copilot plus page chat that understands the current screen, answers questions, and proposes edits you can apply or discard. Voice input included. |
| **Experience** | English and Arabic with full RTL, light and dark themes, PDF viewer with highlights, and session handling. |

## Architecture

```mermaid
flowchart LR
    subgraph HOST["Host"]
        direction TB
        SA["Standalone<br/>browser"]
        PT["Company portal<br/>embedded build"]
    end

    subgraph APP["TalentDesk web app"]
        direction TB
        L["Workspace layout<br/>header · navigation"]
        PG["Pages<br/>home · CV extraction · local hiring · onboarding"]
        CP["Shared components<br/>file viewer · talk · Oracle decision · team"]
        SV["Services<br/>API · session · talk · translation · theme"]
        L --> PG --> CP
        PG --> SV
        CP --> SV
    end

    API["TalentDesk API<br/>/api"]

    SA --> L
    PT -- "portal context and token" --> SV
    SV -- "HTTPS + JWT" --> API

    classDef host fill:#F1F5F9,stroke:#64748B,color:#0F172A
    classDef app fill:#EEF2FF,stroke:#6366F1,color:#1E1B4B
    classDef api fill:#ECFDF5,stroke:#10B981,color:#064E3B
    class SA,PT host
    class L,PG,CP,SV app
    class API api
```

### Screens

```mermaid
flowchart TB
    H["Home"] --> CV["CV extraction"]
    H --> LH["Local hiring"]
    H --> OB["Onboarding"]
    CV --> B["Batch"] --> P["Position"]
    B --> R["Review"]
    LH --> J["Job"] --> A["Applicant"]
    LH --> AD["Advert"]
    LH --> C["Create job"]
    LH --> T["Hiring team"]
    OB --> OC["Candidate"]

    classDef page fill:#F8FAFC,stroke:#334155,color:#0F172A
    class H,CV,LH,OB,B,P,R,J,A,AD,C,T,OC page
```

## Project structure

```text
src/
├── app/
│   ├── layout/          Workspace layout and header
│   ├── pages/
│   │   ├── home/
│   │   ├── cv-extraction/   Batches, positions, review
│   │   ├── local-hiring/    Jobs, adverts, applicants, team
│   │   ├── onboarding/
│   │   ├── sign-in/         Sign in, and choosing a password from a one-time link
│   │   └── lockdown/        Access blocked screen (portal only)
│   ├── components/      File viewer, PDF highlights, talk, floating assistant,
│   │                    Oracle decision, hiring team, Oracle sync, pager, toasts
│   ├── services/        API client, session, auth guard, talk, translation,
│   │                    theme, portal integration, loading
│   ├── pipes/
│   └── utils/
├── environments/        development · production · embedded
public/                  Static assets
nginx.conf               Production web server config
```

## Getting started

**Prerequisites:** Node.js 20+ and a running [TalentDesk API](https://github.com/Sarib110/Talent-Desk-Backend).

```bash
npm ci
npm start
```

Open `http://localhost:4200`. The development build calls the API at `http://localhost:8080`.

## Configuration

Each build reads its settings from `src/environments/`:

| File | Build | Used for |
| --- | --- | --- |
| `environment.ts` | development | Local work |
| `environment.prod.ts` | production | Standalone deployment |
| `environment.embedded.ts` | embedded | Loaded inside the company portal, which supplies the user's token |

| Setting | Purpose |
| --- | --- |
| `baseUrl` | Address of the TalentDesk API. Empty means the same origin as the web app (behind a reverse proxy). Set it to the deployed API URL for the embedded build. |
| `apiPrefix` | API path prefix, `/api` |

### Signing in

People sign in with their email and a password. An admin adds them on the Team page and sends them the one-time link it shows; with it they choose their password. The session is an HTTP-only cookie set by the API, so the page never holds a token. When the API is on another origin, that origin must share the site (for example `app.example.com` and `api.example.com`) and list the web app in `CORS_ORIGINS`.

The first admin gets a link from the API's command line: see the [API README](https://github.com/Sarib110/Talent-Desk-Backend#signing-in).

### Portal embedding

The embedded build registers `window.__agentBootstrap_talentdesk(container)`. Register the agent in the portal with the key `talentdesk`; the portal provides the user context and token.

## Build and deploy

```bash
npm run build -- --configuration production    # or: embedded
npm test
```

Container image, served by nginx on port 8080:

```bash
docker build -t talentdesk-web --build-arg CONFIGURATION=production .
docker run -p 4200:8080 talentdesk-web
```

`CONFIGURATION` accepts `production` or `embedded`.

## Related

- [Talent-Desk-Backend](https://github.com/Sarib110/Talent-Desk-Backend): the FastAPI service, built with Hexagonal Architecture.
