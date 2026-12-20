# TalentDesk Frontend

The TalentDesk recruitment web app. The API is in Talent-Desk-Backend.

Angular. `src/environments/environment.ts` (development) points at `http://localhost:8080`;
`environment.prod.ts` and `environment.embedded.ts` (the build loaded inside the portal) point at the deployed API.

```
npm ci
npm start                       # http://localhost:4200
```

Container (`CONFIGURATION` is `production` or `embedded`):

```
docker build -t talentdesk-frontend --build-arg CONFIGURATION=production .
docker run -p 4200:8080 talentdesk-frontend
```
