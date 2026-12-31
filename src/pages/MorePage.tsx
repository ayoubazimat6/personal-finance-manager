import { LogOut } from 'lucide-react';
import { Button, Page, RowLink } from '../components/ui';
import { MORE } from '../layouts/Shell';
import { supabase } from '../services/supabase';

export default function MorePage() {
  return (
    <Page title="Plus">
      <div className="divided">{MORE.map(({ to, label, detail, icon: I }) => <RowLink key={to} to={to} title={label} detail={detail} icon={<I className="size-5" />} />)}</div>
      <Button variant="secondary" className="mt-8" onClick={() => void supabase.auth.signOut({ scope: 'local' })}><LogOut className="size-5" aria-hidden />Se déconnecter</Button>
    </Page>
  );
}
