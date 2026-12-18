// Which build this is. `VITE_DEPLOYMENT=aws npx vite build` makes the hosted website;
// everything else (dev server, tests, local builds) is the local Moto replay.
const env = import.meta.env ?? {};
export const DEPLOYMENT = env.VITE_DEPLOYMENT === "aws" ? "aws" : "local";
export const REGION = env.VITE_AWS_REGION || "ap-south-1";
