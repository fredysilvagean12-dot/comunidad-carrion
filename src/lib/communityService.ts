import { supabase } from './supabase';
import { isFounderAccount, type UserProfile } from './authUtils';

export type Post = {
  id: string;
  text: string;
  author: string;
  sticker: string | null;
  likes: number;
  created_at?: string;
  user_id?: string | null;
  author_role?: string | null;
  author_career?: string | null;
  author_is_founder?: boolean | null;
};

export type PostComment = {
  id: string;
  post_id: string;
  user_id?: string | null;
  author_name: string;
  author_role: string;
  author_career: string;
  author_is_founder: boolean;
  text: string;
  sticker: string | null;
  created_at?: string;
};

export type RoomMessage = {
  id: string;
  room: string;
  user_id?: string | null;
  author_name: string;
  author_role: string;
  author_career: string;
  author_is_founder: boolean;
  text: string;
  sticker: string | null;
  created_at?: string;
};

const COMMENTS_STORAGE_KEY = 'carrion_comments_fallback_v1';
const ROOMS_STORAGE_KEY = 'carrion_rooms_fallback_v1';
const REPORTS_STORAGE_KEY = 'carrion_reports_fallback_v1';

function isMissingSchemaError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  const code = err.code ?? '';
  const msg = (err.message ?? '').toLowerCase();
  return (
    code === 'PGRST204' ||
    code === 'PGRST205' ||
    code === '42703' ||
    code === '42P01' ||
    msg.includes('schema cache') ||
    msg.includes('does not exist')
  );
}

function readLocalList<T>(key: string): T[] {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T[]) : [];
  } catch {
    return [];
  }
}

function writeLocalList<T>(key: string, items: T[]): void {
  try {
    localStorage.setItem(key, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors
  }
}

export async function fetchProfilesDirectory(): Promise<Record<string, UserProfile>> {
  const { data, error } = await supabase.from('profiles').select('*');
  if (error || !data) return {};
  const map: Record<string, UserProfile> = {};
  for (const row of data as UserProfile[]) {
    const enriched: UserProfile = {
      ...row,
      is_founder: isFounderAccount({
        contact_info: row.contact_info,
        student_code: row.student_code,
        is_founder: row.is_founder,
      }),
    };
    map[row.id] = enriched;
    map[`name:${row.full_name.trim().toLowerCase()}`] = enriched;
  }
  return map;
}

export function resolvePostAuthorMeta(
  post: Post,
  directory: Record<string, UserProfile>,
  currentProfile: UserProfile,
): { role: string; career: string; isFounder: boolean } {
  const matched =
    (post.user_id ? directory[post.user_id] : undefined) ||
    directory[`name:${post.author.trim().toLowerCase()}`] ||
    (post.author.trim().toLowerCase() === currentProfile.full_name.trim().toLowerCase()
      ? currentProfile
      : undefined);

  const role = post.author_role || matched?.role || 'Estudiante';
  const career = post.author_career || matched?.career || 'Instituto Carrión';
  const isFounder = Boolean(
    post.author_is_founder ||
      matched?.is_founder ||
      isFounderAccount({
        contact_info: matched?.contact_info,
        student_code: matched?.student_code,
      }),
  );

  return { role, career, isFounder };
}

export async function createWallPost(
  profile: UserProfile,
  text: string,
  sticker: string | null,
): Promise<{ post: Post | null; error: string | null }> {
  const isFounder = Boolean(profile.is_founder);
  const richPayload = {
    text,
    author: profile.full_name,
    sticker,
    likes: 0,
    user_id: profile.id,
    author_role: profile.role,
    author_career: profile.career,
    author_is_founder: isFounder,
  };

  const firstAttempt = await supabase
    .from('posts')
    .insert(richPayload)
    .select()
    .single();

  if (!firstAttempt.error && firstAttempt.data) {
    return { post: firstAttempt.data as Post, error: null };
  }

  if (isMissingSchemaError(firstAttempt.error)) {
    const fallbackAttempt = await supabase
      .from('posts')
      .insert({
        text,
        author: profile.full_name,
        sticker,
        likes: 0,
      })
      .select()
      .single();

    if (!fallbackAttempt.error && fallbackAttempt.data) {
      return {
        post: {
          ...(fallbackAttempt.data as Post),
          user_id: profile.id,
          author_role: profile.role,
          author_career: profile.career,
          author_is_founder: isFounder,
        },
        error: null,
      };
    }

    return {
      post: null,
      error: fallbackAttempt.error?.message ?? 'No se pudo publicar en el muro.',
    };
  }

  return {
    post: null,
    error: firstAttempt.error?.message ?? 'No se pudo publicar en el muro.',
  };
}

export async function fetchAllComments(): Promise<PostComment[]> {
  const { data, error } = await supabase
    .from('post_comments')
    .select('*')
    .order('created_at', { ascending: true });

  if (!error && data) {
    return data as PostComment[];
  }
  return readLocalList<PostComment>(COMMENTS_STORAGE_KEY);
}

export async function createPostComment(
  postId: string,
  profile: UserProfile,
  text: string,
  sticker: string | null,
): Promise<PostComment> {
  const payload = {
    post_id: postId,
    user_id: profile.id,
    author_name: profile.full_name,
    author_role: profile.role,
    author_career: profile.career,
    author_is_founder: Boolean(profile.is_founder),
    text,
    sticker,
  };

  const { data, error } = await supabase
    .from('post_comments')
    .insert(payload)
    .select()
    .single();

  if (!error && data) {
    return data as PostComment;
  }

  const localItem: PostComment = {
    id: crypto.randomUUID ? crypto.randomUUID() : `local-${Date.now()}`,
    created_at: new Date().toISOString(),
    ...payload,
  };
  const existing = readLocalList<PostComment>(COMMENTS_STORAGE_KEY);
  writeLocalList(COMMENTS_STORAGE_KEY, [...existing, localItem]);
  return localItem;
}

export async function fetchRoomMessages(room: string): Promise<RoomMessage[]> {
  const { data, error } = await supabase
    .from('room_messages')
    .select('*')
    .eq('room', room)
    .order('created_at', { ascending: true })
    .limit(60);

  if (!error && data) {
    return data as RoomMessage[];
  }
  return readLocalList<RoomMessage>(ROOMS_STORAGE_KEY).filter((m) => m.room === room);
}

export async function createRoomMessage(
  room: string,
  profile: UserProfile,
  text: string,
  sticker: string | null,
): Promise<RoomMessage> {
  const payload = {
    room,
    user_id: profile.id,
    author_name: profile.full_name,
    author_role: profile.role,
    author_career: profile.career,
    author_is_founder: Boolean(profile.is_founder),
    text,
    sticker,
  };

  const { data, error } = await supabase
    .from('room_messages')
    .insert(payload)
    .select()
    .single();

  if (!error && data) {
    return data as RoomMessage;
  }

  const localMsg: RoomMessage = {
    id: crypto.randomUUID ? crypto.randomUUID() : `local-${Date.now()}`,
    created_at: new Date().toISOString(),
    ...payload,
  };
  const existing = readLocalList<RoomMessage>(ROOMS_STORAGE_KEY);
  writeLocalList(ROOMS_STORAGE_KEY, [...existing, localMsg]);
  return localMsg;
}

export async function submitPostReport(
  postId: string,
  profile: UserProfile,
  reason: string,
): Promise<void> {
  const { error } = await supabase.from('reports').insert({
    post_id: postId,
    reporter_id: profile.id,
    reporter_name: profile.full_name,
    reason,
  });

  if (error) {
    const existing = readLocalList<{
      post_id: string;
      reporter_id: string;
      reason: string;
      created_at: string;
    }>(REPORTS_STORAGE_KEY);
    writeLocalList(REPORTS_STORAGE_KEY, [
      ...existing,
      {
        post_id: postId,
        reporter_id: profile.id,
        reason,
        created_at: new Date().toISOString(),
      },
    ]);
  }
}
