export const metadata = {
  title: 'Rate Our Service',
  description: 'Tell WashDesk Car Wash and Auto Care how we did.',
  // A private link: keep it out of search engines
  robots: { index: false, follow: false },
};

// Public page for the customer: no login, no dashboard sidebar.
export default function RateLayout({ children }) {
  return children;
}
