import ProtectedRoute from '../components/ProtectedRoute';

export const metadata = {
  title: "Customer Feedback",
  description: "Ratings and comments after each visit, and the WhatsApp request with the Google review link",
};

// Logged-out visitors go to the login page. Every dashboard role may see the
// ratings; only the Super Admin changes the settings.
export default function FeedbackLayout({ children }) {
  return <ProtectedRoute>{children}</ProtectedRoute>;
}
