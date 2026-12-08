import React, { useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Eye,
  EyeOff,
  GraduationCap,
  IdCard,
  Lock,
  Mail,
  ShieldCheck,
  Sparkles,
  User,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import {
  extractNineDigitPhone,
  isFounderAccount,
  isValidContactInput,
  normalizeAuthEmail,
  PROFILE_CAREERS,
  validateInstitutionalCode,
  type UserProfile,
  type UserRole,
} from '../lib/authUtils';
import { logError } from '../lib/errorLogger';

type AuthMode = 'login' | 'register';

interface AuthScreenProps {
  onAuthenticated: (profile: UserProfile) => void;
}

export function AuthScreen({ onAuthenticated }: AuthScreenProps) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState<UserRole>('Estudiante');
  const [career, setCareer] = useState<string>('Enfermería');
  const [contact, setContact] = useState('');
  const [password, setPassword] = useState('');
  const [studentCode, setStudentCode] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const detectedPhone = extractNineDigitPhone(contact);

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setErrorMsg(null);
    setInfoMsg(null);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    if (!isValidContactInput(contact)) {
      setErrorMsg('Ingresa un correo electrónico válido o tu celular de 9 dígitos.');
      return;
    }
    if (password.length < 6) {
      setErrorMsg('La contraseña debe tener al menos 6 caracteres.');
      return;
    }

    setLoading(true);
    try {
      const authEmail = normalizeAuthEmail(contact);
      const { data, error } = await supabase.auth.signInWithPassword({
        email: authEmail,
        password,
      });

      if (error) {
        setErrorMsg(
          error.message.includes('Invalid login credentials')
            ? 'Credenciales incorrectas. Verifica tu correo/celular y contraseña.'
            : error.message,
        );
        return;
      }

      if (!data.user) {
        setErrorMsg('No se pudo iniciar sesión. Intenta nuevamente.');
        return;
      }

      const { data: existingProfile } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', data.user.id)
        .maybeSingle();

      const meta = (data.user.user_metadata ?? {}) as Partial<UserProfile>;
      const resolvedProfile: UserProfile = {
        id: data.user.id,
        full_name:
          existingProfile?.full_name ||
          meta.full_name ||
          data.user.email?.split('@')[0] ||
          'Usuario Carrión',
        role:
          existingProfile?.role === 'Docente' || meta.role === 'Docente'
            ? 'Docente'
            : 'Estudiante',
        student_code: existingProfile?.student_code || meta.student_code || 'SIN-CODIGO',
        contact_info: existingProfile?.contact_info || meta.contact_info || contact.trim(),
        career: existingProfile?.career || meta.career || 'Enfermería',
        is_founder: isFounderAccount({
          email: data.user.email,
          contact_info: existingProfile?.contact_info || contact.trim(),
          student_code: existingProfile?.student_code || meta.student_code,
          is_founder: existingProfile?.is_founder,
        }),
      };

      if (!existingProfile) {
        await supabase.from('profiles').upsert({
          id: resolvedProfile.id,
          full_name: resolvedProfile.full_name,
          role: resolvedProfile.role,
          student_code: resolvedProfile.student_code,
          contact_info: resolvedProfile.contact_info,
          career: resolvedProfile.career,
        });
      }

      onAuthenticated(resolvedProfile);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error inesperado al iniciar sesión';
      setErrorMsg(msg);
      logError(err instanceof Error ? err : msg).catch(() => {});
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    if (fullName.trim().length < 3) {
      setErrorMsg('Ingresa tu nombre completo.');
      return;
    }

    if (!isValidContactInput(contact)) {
      setErrorMsg(
        'Ingresa un correo electrónico válido o un número celular peruano de 9 dígitos.',
      );
      return;
    }

    if (password.length < 6) {
      setErrorMsg('La contraseña debe tener mínimo 6 caracteres.');
      return;
    }

    const codeValidation = validateInstitutionalCode(studentCode);
    if (!codeValidation.valid) {
      setErrorMsg(
        codeValidation.error ??
          'Acceso exclusivo para estudiantes y docentes del Instituto Carrión',
      );
      return;
    }

    setLoading(true);
    try {
      const authEmail = normalizeAuthEmail(contact);
      const rawContact = contact.trim();
      const cleanName = fullName.trim();

      const { data, error } = await supabase.auth.signUp({
        email: authEmail,
        password,
        options: {
          data: {
            full_name: cleanName,
            role,
            student_code: codeValidation.normalized,
            contact_info: rawContact,
            career,
          },
        },
      });

      if (error) {
        setErrorMsg(error.message);
        return;
      }

      if (!data.user) {
        setErrorMsg('No se pudo completar el registro. Inténtalo de nuevo.');
        return;
      }

      const profileRow = {
        id: data.user.id,
        full_name: cleanName,
        role,
        student_code: codeValidation.normalized,
        contact_info: rawContact,
        career,
      };

      const { error: profileError } = await supabase.from('profiles').upsert(profileRow);
      if (profileError) {
        console.error('Error guardando perfil:', profileError);
        logError(profileError.message).catch(() => {});
      }

      if (!data.session) {
        setInfoMsg(
          'Cuenta creada. Si tu proyecto tiene verificación de correo activa, confirma tu correo y luego inicia sesión.',
        );
        setMode('login');
        return;
      }

      onAuthenticated({
        ...profileRow,
        is_founder: isFounderAccount({
          email: authEmail,
          contact_info: rawContact,
          student_code: codeValidation.normalized,
        }),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error inesperado al crear cuenta';
      setErrorMsg(msg);
      logError(err instanceof Error ? err : msg).catch(() => {});
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[100dvh] w-full bg-slate-100 flex flex-col items-center justify-center px-4 py-6 safe-top safe-bottom">
      <div className="w-full max-w-md space-y-4">
        {/* Main Instagram-style Auth Card */}
        <div className="overflow-hidden rounded-3xl bg-white shadow-xl ring-1 ring-slate-200/80">
          {/* Brand Banner */}
          <div className="carrion-gradient px-6 pt-7 pb-6 text-center text-white">
            <div className="mx-auto mb-3 flex h-20 w-20 items-center justify-center rounded-2xl bg-white/95 p-1.5 shadow-lg ring-4 ring-white/25">
              <img
                src="/logo.png"
                alt="Logo Comunidad Carrión"
                className="h-full w-full rounded-xl object-contain"
              />
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight">Comunidad Carrión</h1>
            <p className="mt-1 inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-0.5 text-xs font-medium text-white/95 backdrop-blur-sm">
              <Sparkles className="h-3.5 w-3.5 text-amber-300" />
              Una iniciativa de Fredy Silva
            </p>
          </div>

          <div className="px-6 pt-5 pb-6">
            {/* Mode Switcher */}
            <div className="mb-5 grid grid-cols-2 rounded-2xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => switchMode('login')}
                className={`rounded-xl py-2 text-sm font-semibold transition-all ${
                  mode === 'login'
                    ? 'bg-white text-[#0d3b66] shadow-sm'
                    : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                Iniciar Sesión
              </button>
              <button
                type="button"
                onClick={() => switchMode('register')}
                className={`rounded-xl py-2 text-sm font-semibold transition-all ${
                  mode === 'register'
                    ? 'bg-white text-[#0d3b66] shadow-sm'
                    : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                Crear Cuenta
              </button>
            </div>

            {/* Alerts */}
            {errorMsg && (
              <div className="mb-4 flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-xs font-medium text-rose-800">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <span>{errorMsg}</span>
              </div>
            )}

            {infoMsg && (
              <div className="mb-4 rounded-2xl border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-xs font-medium text-emerald-800">
                {infoMsg}
              </div>
            )}

            {mode === 'login' ? (
              <form onSubmit={handleLogin} className="space-y-3.5">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Correo o celular (9 dígitos)
                  </label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={contact}
                      onChange={(e) => setContact(e.target.value)}
                      placeholder="correo@carrion.edu.pe o 987654321"
                      autoComplete="username"
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#00a896] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00a896]/20"
                    />
                  </div>
                  {detectedPhone && (
                    <p className="mt-1 text-[11px] font-medium text-[#007f72]">
                      Acceso móvil: {detectedPhone}@carrion.edu.pe
                    </p>
                  )}
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Contraseña
                  </label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Mínimo 6 caracteres"
                      autoComplete="current-password"
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#00a896] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00a896]/20"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label="Mostrar u ocultar contraseña"
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="carrion-gradient mt-2 w-full rounded-xl py-3 text-sm font-bold text-white shadow-md transition-opacity hover:opacity-95 disabled:opacity-60"
                >
                  {loading ? 'Ingresando...' : 'Iniciar Sesión'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleRegister} className="space-y-3.5">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Nombre completo
                  </label>
                  <div className="relative">
                    <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Ej. María Quispe Huamán"
                      autoComplete="name"
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#00a896] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00a896]/20"
                    />
                  </div>
                </div>

                {/* Role Selector */}
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                    Rol en el Instituto Carrión
                  </label>
                  <div className="grid grid-cols-2 gap-2.5">
                    {(['Estudiante', 'Docente'] as const).map((option) => {
                      const active = role === option;
                      return (
                        <button
                          key={option}
                          type="button"
                          onClick={() => setRole(option)}
                          className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-bold transition-all ${
                            active
                              ? 'border-[#00a896] bg-[#00a896]/10 text-[#0d3b66] ring-2 ring-[#00a896]/25'
                              : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                          }`}
                        >
                          {option === 'Estudiante' ? (
                            <GraduationCap className="h-4 w-4 text-[#00a896]" />
                          ) : (
                            <ShieldCheck className="h-4 w-4 text-[#0d3b66]" />
                          )}
                          {option}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Career Selector */}
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Carrera / Área
                  </label>
                  <div className="relative">
                    <BookOpen className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <select
                      value={career}
                      onChange={(e) => setCareer(e.target.value)}
                      className="w-full appearance-none rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-8 text-sm text-slate-900 focus:border-[#00a896] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00a896]/20"
                    >
                      {PROFILE_CAREERS.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Email or 9-digit Phone */}
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Correo electrónico o celular (9 dígitos)
                  </label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={contact}
                      onChange={(e) => setContact(e.target.value)}
                      placeholder="correo@ejemplo.com o 987654321"
                      autoComplete="email"
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#00a896] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00a896]/20"
                    />
                  </div>
                  {detectedPhone && (
                    <p className="mt-1 text-[11px] font-medium text-[#007f72]">
                      Se registrará internamente como {detectedPhone}@carrion.edu.pe
                    </p>
                  )}
                </div>

                {/* Institutional Code */}
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Código de {role} del Instituto Carrión
                  </label>
                  <div className="relative">
                    <IdCard className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={studentCode}
                      onChange={(e) => setStudentCode(e.target.value.toUpperCase())}
                      placeholder="Ej. 20241234 o DOC12345"
                      maxLength={10}
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-3 text-sm font-semibold uppercase tracking-wide text-slate-900 placeholder:font-normal placeholder:normal-case placeholder:tracking-normal placeholder:text-slate-400 focus:border-[#00a896] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00a896]/20"
                    />
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Obligatorio: código institucional de 7 a 10 caracteres alfanuméricos.
                  </p>
                </div>

                {/* Password */}
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Contraseña
                  </label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Mínimo 6 caracteres"
                      autoComplete="new-password"
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#00a896] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00a896]/20"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label="Mostrar u ocultar contraseña"
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="carrion-gradient mt-2 w-full rounded-xl py-3 text-sm font-bold text-white shadow-md transition-opacity hover:opacity-95 disabled:opacity-60"
                >
                  {loading ? 'Creando cuenta...' : 'Crear Cuenta'}
                </button>
              </form>
            )}
          </div>
        </div>

        {/* Instagram-style Secondary Prompt Card */}
        <div className="rounded-2xl bg-white px-5 py-4 text-center text-sm text-slate-600 shadow-sm ring-1 ring-slate-200/80">
          {mode === 'login' ? (
            <>
              ¿No tienes una cuenta?{' '}
              <button
                type="button"
                onClick={() => switchMode('register')}
                className="font-bold text-[#007f72] hover:underline"
              >
                Regístrate
              </button>
            </>
          ) : (
            <>
              ¿Ya tienes cuenta en Carrión?{' '}
              <button
                type="button"
                onClick={() => switchMode('login')}
                className="font-bold text-[#0d3b66] hover:underline"
              >
                Inicia sesión
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
