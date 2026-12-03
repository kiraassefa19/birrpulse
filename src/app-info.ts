/** Shown on the About page. The version must match app.config.js (a test checks), so a release is never mislabelled. */
export const APP_VERSION = '1.0.0';

/** The Android build number (`versionCode`); raised for every release uploaded to Play. Kept in step with app.config.js by a test. */
export const APP_BUILD = 1;

/** Set to the published privacy policy address before releasing; the About page links to it when this is not empty. */
export const PRIVACY_POLICY_URL: string = '';

/** Where people can write for help. Must match the contact in docs/privacy-policy.md (a test checks). */
export const SUPPORT_EMAIL: string = 'kirubelassefa29@gmail.com';

/** The app's name and the words used to describe it, in one place so every screen, the store listing and the splash say the same thing. */
export const BRAND = {
  name: 'BirrPulse',
  tagline: 'Know where every birr goes',
  /** The Play Store name (30 characters at most); the launcher name stays the short one. */
  storeTitle: 'BirrPulse: Budget Tracker',
  /** The Play Store short description (80 characters at most). */
  shortDescription: 'Budget, bills and spending from your bank messages. Private, on your phone.',
  /** The three things the first screen promises. */
  points: [
    { title: 'Automatic tracking', text: 'Bank messages become clean transactions' },
    { title: 'Smart transfers', text: "Moving your own money isn't spending" },
    { title: 'A plan for every payday', text: 'Budgets, bills and a safe amount to spend today' },
  ],
} as const;
