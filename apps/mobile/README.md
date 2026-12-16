# IdhrimenIw — mobile app

React Native + Expo (Router) + TypeScript + expo-sqlite. Offline-first: SQLite is the source of truth.

```bash
npm install
npx expo start
npm run lint && npm run typecheck && npm test
```

- Routes live in `src/app`; pure logic (money, FX, periods, statistics, import, backup crypto) lives in `src/engine` and is unit-tested.
- Add dependencies with `npx expo install <package>` so versions match the Expo SDK.
- The overall design is described in [../../docs/architecture.md](../../docs/architecture.md).
