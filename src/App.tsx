import { useCallback, useEffect, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import { supabase } from './lib/supabase';
import { isFounderAccount, type UserProfile } from './lib/authUtils';
import { logError } from './lib/errorLogger';
import { AuthScreen } from './components/AuthScreen';
import { MainApp } from './components/MainApp';

async function resolveProfileFromUser(user: User): Promise<UserProfile> {
  const { data: dbProfile } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .maybeSingle();

  const meta = (user.user_metadata ?? {}) as Partial<UserProfile>;
  const fullName =
    dbProfile?.full_name ||
    meta.full_name ||
    user.email?.split('@')[0] ||
    'Usuario Carrión';
  const role =
    dbProfile?.role === 'Docente' || meta.role === 'Docente'
      ? 'Docente'
      : 'Estudiante';
  const studentCode = dbProfile?.student_code || meta.student_code || 'CARRION01';
  const contactInfo = dbProfile?.contact_info || meta.contact_info || user.email || '';
  const career = dbProfile?.career || meta.career || 'Enfermería';

  if (!dbProfile) {
    await supabase.from('profiles').upsert({
      id: user.id,
      full_name: fullName,
      role,
      student_code: studentCode,
      contact_info: contactInfo,
      career,
    });
  }

  return {
    id: user.id,
    full_name: fullName,
    role,
    student_code: studentCode,
    contact_info: contactInfo,
    career,
    is_founder: isFounderAccount({
      email: user.email,
      contact_info: contactInfo,
      student_code: studentCode,
      is_founder: dbProfile?.is_founder,
    }),
  };
}

export default function App() {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);

  const hydrateUser = useCallback(async (user: User | null) => {
    if (!user) {
      setProfile(null);
      setCheckingSession(false);
      return;
    }
    try {
      const resolved = await resolveProfileFromUser(user);
      setProfile(resolved);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error hidratando sesión';
      logError(err instanceof Error ? err : msg).catch(() => {});
    } finally {
      setCheckingSession(false);
    }
  }, []);

  useEffect(() => {
    let active = true;

    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!active) return;
        hydrateUser(data.session?.user ?? null);
      })
      .catch((err) => {
        if (!active) return;
        logError(err instanceof Error ? err : String(err)).catch(() => {});
        setCheckingSession(false);
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      hydrateUser(session?.user ?? null);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [hydrateUser]);

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    setProfile(null);
  };

  if (checkingSession) {
    return (
      <div className="carrion-gradient flex min-h-[100dvh] flex-col items-center justify-center px-6 text-center text-white">
        <div className="mb-4 flex h-24 w-24 items-center justify-center rounded-3xl bg-white p-2 shadow-xl">
          <img
            src="/logo.png"
            alt="Comunidad Carrión"
            className="h-full w-full rounded-2xl object-contain"
          />
        </div>
        <h1 className="text-xl font-extrabold tracking-tight">Comunidad Carrión</h1>
        <p className="mt-1 text-xs text-white/80">Cargando tu sesión...</p>
      </div>
    );
  }

  if (!profile) {
    return <AuthScreen onAuthenticated={setProfile} />;
  }

  return <MainApp profile={profile} onSignOut={handleSignOut} />;
}
