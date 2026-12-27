/** Runs before `npm run test:e2e:ci`, which has no limits. */
if (!process.env.CI) {
  console.error("This command has no limits, so it only runs in CI. On your computer, use: npm run test:e2e");
  process.exit(1);
}
