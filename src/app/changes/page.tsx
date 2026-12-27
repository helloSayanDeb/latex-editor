import { permanentRedirect } from 'next/navigation';

export default function ChangesRedirectPage() {
  permanentRedirect('/changelog');
}
