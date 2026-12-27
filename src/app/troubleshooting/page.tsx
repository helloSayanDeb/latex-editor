import { permanentRedirect } from 'next/navigation';

export default function TroubleshootingRedirectPage() {
  permanentRedirect('/faqs');
}
