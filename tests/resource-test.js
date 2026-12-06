import { test as base, expect } from '@playwright/test';

// Presenter, worksheet and catalogue tests exercise the resources as an authorised teacher.
const staffFirebase = `
  const user = { uid: 'test-owner', email: 'jackhughes.h@gmail.com', emailVerified: true };
  export default {
    auth: { currentUser: user, async authStateReady() {} },
    db: {}, doc: (_, ...path) => path.join('/'),
    async getDoc() { return { exists: () => false }; }
  };
`;

export function allowStaffResources(target) {
  return target.route(/\/pilot-firebase[^/]*\.js(?:\?.*)?$/, (route) =>
    route.fulfill({ contentType: 'text/javascript', body: staffFirebase }));
}

export const test = base.extend({
  staffAccess: [async ({ context }, use) => {
    await allowStaffResources(context);
    await use();
  }, { auto: true }],
});

export { expect };
