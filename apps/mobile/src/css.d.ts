// Lets TypeScript accept side-effect CSS imports (e.g. '@/global.css') on a clean checkout,
// where the generated expo-env.d.ts does not exist yet.
declare module '*.css';
