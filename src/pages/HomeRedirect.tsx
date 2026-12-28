import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { useAuth } from '../App';
import { supabase } from '../lib/supabase';

interface HospitalRow {
  id: string;
  hospital_name: string;
  status: string;
  onboarding_status: string;
  configuration_version_id: string | null;
}

export default function HomeRedirect() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!user) {
      navigate('/login', { replace: true });
      return;
    }

    let cancelled = false;
    (async () => {
      const { data: memberships, error } = await supabase
        .from('institution_memberships')
        .select('hospital_id, status, created_at')
        .eq('user_id', user.id)
        .eq('status', 'active')
        .order('created_at', { ascending: false });

      if (cancelled) return;
      if (error) {
        setMessage(`Could not load your hospital access: ${error.message}`);
        return;
      }
      if (!memberships || memberships.length === 0) {
        setMessage(
          'This account is not linked to any hospital yet. Open your setup link email from CuraNet or contact your hospital administrator.',
        );
        return;
      }

      const ids = memberships.map((m) => m.hospital_id);
      const { data: hospitals, error: hospError } = await supabase
        .from('hospitals')
        .select('id, hospital_name, status, onboarding_status, configuration_version_id')
        .in('id', ids);

      if (cancelled) return;
      if (hospError) {
        setMessage(`Could not load hospital status: ${hospError.message}`);
        return;
      }

      const rows = (hospitals ?? []) as HospitalRow[];
      const activeHospital = rows.find(
        (h) =>
          (h.onboarding_status === 'active' || h.status === 'active') &&
          Boolean(h.configuration_version_id),
      );

      if (activeHospital) {
        navigate('/hms', { replace: true });
        return;
      }

      // Fall back to the newest membership's onboarding workspace
      const fallbackId = memberships[0].hospital_id;
      navigate(`/onboarding/${fallbackId}`, { replace: true });
    })();

    return () => {
      cancelled = true;
    };
  }, [navigate, user]);

  if (!message) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-[#f8f7fc]">
        <div className="h-9 w-9 animate-spin rounded-full border-2 border-[#582BE8] border-t-transparent" />
        <p className="text-xs font-medium text-[#5d5878]">Opening your hospital portal…</p>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#f8f7fc] p-6">
      <div className="max-w-md rounded-2xl border border-[#e5e0f4] bg-white p-8 text-center shadow-sm">
        <ShieldAlert className="mx-auto h-10 w-10 text-[#582BE8]" />
        <h1 className="mt-4 text-xl font-bold text-[#16132b]">No hospital linked</h1>
        <p className="mt-2 text-sm text-[#5d5878]">{message}</p>
        <button
          type="button"
          onClick={() => void logout().then(() => navigate('/login'))}
          className="mt-6 rounded-xl bg-[#582BE8] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#4620C4]"
        >
          Sign out
        </button>
      </div>
    </div>
  );
}
