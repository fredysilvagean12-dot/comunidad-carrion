import { BadgeCheck, Crown, GraduationCap, ShieldCheck } from 'lucide-react';
import type { UserRole } from '../lib/authUtils';

export function RoleBadge({ role }: { role: UserRole | string }) {
  const isTeacher = role === 'Docente';
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold tracking-tight ${
        isTeacher
          ? 'bg-[#0d3b66]/10 text-[#0d3b66] border border-[#0d3b66]/20'
          : 'bg-[#00a896]/12 text-[#007f72] border border-[#00a896]/25'
      }`}
    >
      {isTeacher ? (
        <ShieldCheck className="h-3 w-3" />
      ) : (
        <GraduationCap className="h-3 w-3" />
      )}
      {isTeacher ? 'Docente' : 'Estudiante'}
    </span>
  );
}

export function FounderBadge({ compact = false }: { compact?: boolean }) {
  return (
    <span
      title="Creador verificado de Comunidad Carrión"
      className="inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-500 px-2.5 py-0.5 text-[11px] font-bold text-slate-950 shadow-sm ring-1 ring-amber-500/40"
    >
      <Crown className="h-3 w-3 fill-amber-700 text-amber-900" />
      <span>{compact ? 'Fundador' : 'Fundador • Creador'}</span>
      <BadgeCheck className="h-3.5 w-3.5 text-[#0d3b66]" />
    </span>
  );
}

export function CareerBadge({ career }: { career: string }) {
  return (
    <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-700 border border-slate-200">
      {career}
    </span>
  );
}
