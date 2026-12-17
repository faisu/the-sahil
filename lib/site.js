// Who the site speaks for. Everything that names the company or says how to reach it reads from here.
//
// The platform is Storey, to be served at storey.neuralkw.com. Until that domain is mapped the same build also answers
// at the old Vercel address: set NEXT_PUBLIC_SITE_URL to override the address used in canonical and Open Graph URLs.
// STILL TO FILL IN: whether the phone is on WhatsApp, an email address, a contact name, and logo artwork (the brand is
// a text wordmark until then). A contact field left null is not shown.
export const SITE = {
  name: 'Storey',
  line: 'Immersive 3D for real-estate projects',
  url: process.env.NEXT_PUBLIC_SITE_URL || 'https://storey.neuralkw.com',
  contact: {
    person: null,     // e.g. 'A. Name'
    phone: '+91 99702 57506',
    whatsapp: null,   // digits only, with country code, e.g. '9198xxxxxxxx'
    email: null,      // e.g. 'hello@example.com'
  },
  demo: 'krishna-kaveri',   // the demonstration project (lib/projects.js)
};
export const hasContact = () => Object.values(SITE.contact).some(Boolean);
