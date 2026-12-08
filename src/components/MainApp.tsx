import React, { useEffect, useState } from 'react';
import {
  ChevronLeft,
  Flag,
  Heart,
  Info,
  LogOut,
  MessageCircle,
  MessageSquareText,
  Send,
  Sparkles,
  Sticker,
  Trash2,
  User as UserIcon,
  Users,
  X,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import {
  CAREERS,
  formatRelativeTime,
  getInitials,
  STICKER_OPTIONS,
  type UserProfile,
} from '../lib/authUtils';
import {
  createPostComment,
  createRoomMessage,
  createWallPost,
  fetchAllComments,
  fetchProfilesDirectory,
  fetchRoomMessages,
  resolvePostAuthorMeta,
  submitPostReport,
  type Post,
  type PostComment,
  type RoomMessage,
} from '../lib/communityService';
import { logError } from '../lib/errorLogger';
import { CareerBadge, FounderBadge, RoleBadge } from './Badges';
import { AdminMonitor } from './AdminMonitor';

type TabKey = 'wall' | 'rooms' | 'profile';

interface MainAppProps {
  profile: UserProfile;
  onSignOut: () => Promise<void>;
}

export function MainApp({ profile, onSignOut }: MainAppProps) {
  const [activeTab, setActiveTab] = useState<TabKey>('wall');
  const [posts, setPosts] = useState<Post[]>([]);
  const [comments, setComments] = useState<PostComment[]>([]);
  const [profilesDir, setProfilesDir] = useState<Record<string, UserProfile>>({});

  const [newPost, setNewPost] = useState('');
  const [selectedSticker, setSelectedSticker] = useState<string>('');
  const [showPostStickers, setShowPostStickers] = useState(false);
  const [publishing, setPublishing] = useState(false);

  const [openCommentsFor, setOpenCommentsFor] = useState<string | null>(null);
  const [commentDraft, setCommentDraft] = useState('');
  const [commentSticker, setCommentSticker] = useState('');
  const [showCommentStickers, setShowCommentStickers] = useState(false);

  const [activeRoom, setActiveRoom] = useState<string | null>(null);
  const [roomMessages, setRoomMessages] = useState<RoomMessage[]>([]);
  const [roomDraft, setRoomDraft] = useState('');
  const [roomSticker, setRoomSticker] = useState('');
  const [showRoomStickers, setShowRoomStickers] = useState(false);

  const [toast, setToast] = useState<string | null>(null);

  const showToast = (message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((current) => (current === message ? null : current));
    }, 3000);
  };

  // Load initial posts, comments, profiles directory & subscribe to Realtime v2
  useEffect(() => {
    const loadInitial = async () => {
      const [postsRes, commentsRes, dirRes] = await Promise.all([
        supabase
          .from('posts')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(50),
        fetchAllComments(),
        fetchProfilesDirectory(),
      ]);

      if (!postsRes.error && postsRes.data) {
        setPosts(postsRes.data as Post[]);
      } else if (postsRes.error) {
        logError(`Error cargando posts: ${postsRes.error.message}`).catch(() => {});
      }
      setComments(commentsRes);
      setProfilesDir(dirRes);
    };

    loadInitial();

    const postsChannel = supabase
      .channel('posts-live')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'posts' },
        (payload) => {
          const incoming = payload.new as Post;
          setPosts((prev) => {
            if (prev.some((p) => p.id === incoming.id)) return prev;
            return [incoming, ...prev];
          });
        },
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'posts' },
        (payload) => {
          const updated = payload.new as Post;
          setPosts((prev) => prev.map((p) => (p.id === updated.id ? { ...p, ...updated } : p)));
        },
      )
      .on(
        'postgres_changes',
        { event: 'DELETE', schema: 'public', table: 'posts' },
        (payload) => {
          const deletedId = (payload.old as { id?: string }).id;
          if (deletedId) {
            setPosts((prev) => prev.filter((p) => p.id !== deletedId));
          }
        },
      )
      .subscribe();

    const commentsChannel = supabase
      .channel('post-comments-live')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'post_comments' },
        (payload) => {
          const incoming = payload.new as PostComment;
          setComments((prev) => {
            if (prev.some((c) => c.id === incoming.id)) return prev;
            return [...prev, incoming];
          });
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(postsChannel);
      supabase.removeChannel(commentsChannel);
    };
  }, []);

  // Load & subscribe to active career room chat
  useEffect(() => {
    if (!activeRoom) return;

    fetchRoomMessages(activeRoom).then(setRoomMessages);

    const roomChannel = supabase
      .channel(`room-${activeRoom}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'room_messages',
          filter: `room=eq.${activeRoom}`,
        },
        (payload) => {
          const incoming = payload.new as RoomMessage;
          setRoomMessages((prev) => {
            if (prev.some((m) => m.id === incoming.id)) return prev;
            return [...prev, incoming];
          });
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(roomChannel);
    };
  }, [activeRoom]);

  const handlePublishPost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPost.trim() && !selectedSticker) return;

    setPublishing(true);
    const { post, error } = await createWallPost(
      profile,
      newPost.trim() || selectedSticker,
      selectedSticker || null,
    );
    setPublishing(false);

    if (error) {
      showToast('Error al publicar. Revisa tu conexión.');
      logError(`Error al publicar: ${error}`).catch(() => {});
      return;
    }

    if (post) {
      setPosts((prev) => (prev.some((p) => p.id === post.id) ? prev : [post, ...prev]));
    }
    setNewPost('');
    setSelectedSticker('');
    setShowPostStickers(false);
  };

  const handleLikePost = async (post: Post) => {
    const nextLikes = (post.likes ?? 0) + 1;
    setPosts((prev) => prev.map((p) => (p.id === post.id ? { ...p, likes: nextLikes } : p)));
    const { error } = await supabase
      .from('posts')
      .update({ likes: nextLikes })
      .eq('id', post.id);
    if (error) {
      logError(`Error dando like: ${error.message}`).catch(() => {});
    }
  };

  const handleSubmitComment = async (e: React.FormEvent, postId: string) => {
    e.preventDefault();
    if (!commentDraft.trim() && !commentSticker) return;

    const created = await createPostComment(
      postId,
      profile,
      commentDraft.trim() || commentSticker,
      commentSticker || null,
    );

    setComments((prev) =>
      prev.some((c) => c.id === created.id) ? prev : [...prev, created],
    );
    setCommentDraft('');
    setCommentSticker('');
    setShowCommentStickers(false);
  };

  const handleReportPost = async (post: Post) => {
    await submitPostReport(post.id, profile, 'Contenido inapropiado o spam');
    showToast('Reporte enviado para moderación. ¡Gracias por cuidar la comunidad!');
  };

  const handleDeletePost = async (postId: string) => {
    const { error } = await supabase.from('posts').delete().eq('id', postId);
    if (!error) {
      setPosts((prev) => prev.filter((p) => p.id !== postId));
      showToast('Publicación eliminada por moderación.');
    }
  };

  const handleSendRoomMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRoom || (!roomDraft.trim() && !roomSticker)) return;

    const created = await createRoomMessage(
      activeRoom,
      profile,
      roomDraft.trim() || roomSticker,
      roomSticker || null,
    );

    setRoomMessages((prev) =>
      prev.some((m) => m.id === created.id) ? prev : [...prev, created],
    );
    setRoomDraft('');
    setRoomSticker('');
    setShowRoomStickers(false);
  };

  return (
    <div className="min-h-[100dvh] bg-slate-100 pb-24">
      {/* Sticky Mobile App Header */}
      <header className="carrion-gradient sticky top-0 z-30 text-white shadow-md safe-top">
        <div className="mx-auto flex max-w-2xl items-center justify-between px-4 py-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white p-1 shadow-sm">
              <img
                src="/logo.png"
                alt="Comunidad Carrión"
                className="h-full w-full rounded-lg object-contain"
              />
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-base font-extrabold leading-tight">
                Comunidad Carrión
              </h1>
              <p className="truncate text-[11px] font-medium text-white/85">
                Creado por Fredy Silva
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {profile.is_founder ? (
              <FounderBadge compact />
            ) : (
              <span className="rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-sm">
                {profile.role}
              </span>
            )}
          </div>
        </div>
      </header>

      {/* Toast Feedback */}
      {toast && (
        <div className="fixed left-1/2 top-20 z-40 w-[90%] max-w-sm -translate-x-1/2 rounded-2xl bg-slate-900 px-4 py-3 text-center text-xs font-semibold text-white shadow-lg">
          {toast}
        </div>
      )}

      {/* Main Mobile Container */}
      <main className="mx-auto max-w-2xl px-3.5 pt-4 space-y-4">
        {activeTab === 'wall' && (
          <>
            {/* Post Composer connected to Authenticated User */}
            <form
              onSubmit={handlePublishPost}
              className="rounded-3xl bg-white p-4 shadow-sm ring-1 ring-slate-200/80"
            >
              <div className="mb-3 flex items-center gap-2.5">
                <div className="carrion-gradient flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white">
                  {getInitials(profile.full_name)}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="truncate text-sm font-bold text-slate-900">
                      {profile.full_name}
                    </span>
                    {profile.is_founder && <FounderBadge compact />}
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                    <RoleBadge role={profile.role} />
                    <CareerBadge career={profile.career} />
                  </div>
                </div>
              </div>

              <textarea
                rows={3}
                value={newPost}
                onChange={(e) => setNewPost(e.target.value)}
                placeholder="¿Qué está pasando en tu sede o clase hoy?"
                className="w-full resize-none rounded-2xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#00a896] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#00a896]/20"
              />

              {selectedSticker && (
                <div className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-[#00a896]/12 px-3 py-1 text-xs font-semibold text-[#007f72]">
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>{selectedSticker}</span>
                  <button
                    type="button"
                    onClick={() => setSelectedSticker('')}
                    aria-label="Quitar sticker"
                    className="ml-1 rounded-full p-0.5 hover:bg-[#00a896]/20"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              )}

              {showPostStickers && (
                <div className="mt-3 flex flex-wrap gap-1.5 rounded-2xl bg-slate-50 p-2.5 ring-1 ring-slate-200/70">
                  {STICKER_OPTIONS.map((sticker) => {
                    const selected = selectedSticker === sticker;
                    return (
                      <button
                        key={sticker}
                        type="button"
                        onClick={() => setSelectedSticker(selected ? '' : sticker)}
                        className={`rounded-full px-3 py-1 text-xs font-semibold transition-all ${
                          selected
                            ? 'carrion-gradient text-white shadow-sm'
                            : 'bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {sticker}
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="mt-3 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setShowPostStickers((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-200"
                >
                  <Sticker className="h-4 w-4 text-[#00a896]" />
                  Stickers Carrión
                </button>

                <button
                  type="submit"
                  disabled={publishing || (!newPost.trim() && !selectedSticker)}
                  className="carrion-gradient inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold text-white shadow-sm transition-opacity hover:opacity-95 disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" />
                  {publishing ? 'Publicando...' : 'Publicar'}
                </button>
              </div>
            </form>

            {/* Live Wall Feed */}
            <section className="space-y-3">
              {posts.length === 0 ? (
                <div className="rounded-3xl bg-white p-8 text-center shadow-sm ring-1 ring-slate-200/80">
                  <p className="text-sm font-semibold text-slate-700">
                    Aún no hay publicaciones en el muro.
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    ¡Sé el primero en compartir un mensaje o sticker con tu carrera!
                  </p>
                </div>
              ) : (
                posts.map((post) => {
                  const meta = resolvePostAuthorMeta(post, profilesDir, profile);
                  const postComments = comments.filter((c) => c.post_id === post.id);
                  const commentsOpen = openCommentsFor === post.id;

                  return (
                    <article
                      key={post.id}
                      data-post-id={post.id}
                      className="rounded-3xl bg-white p-4 shadow-sm ring-1 ring-slate-200/80"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="carrion-gradient flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white">
                            {getInitials(post.author)}
                          </div>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="truncate text-sm font-bold text-slate-900">
                                {post.author}
                              </span>
                              {meta.isFounder && <FounderBadge compact />}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                              <RoleBadge role={meta.role} />
                              <CareerBadge career={meta.career} />
                              <span className="text-[11px] text-slate-400">
                                • {formatRelativeTime(post.created_at)}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1">
                          {profile.is_founder && (
                            <button
                              type="button"
                              onClick={() => handleDeletePost(post.id)}
                              title="Eliminar publicación (Moderación)"
                              className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleReportPost(post)}
                            title="Reportar publicación"
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-amber-50 hover:text-amber-600"
                          >
                            <Flag className="h-4 w-4" />
                          </button>
                        </div>
                      </div>

                      <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-slate-800">
                        {post.text}
                      </p>

                      {post.sticker && (
                        <div className="mt-2.5 inline-flex items-center gap-1.5 rounded-2xl bg-gradient-to-r from-[#0d3b66]/10 to-[#00a896]/15 px-3 py-1.5 text-xs font-bold text-[#0d3b66] ring-1 ring-[#00a896]/25">
                          <Sparkles className="h-3.5 w-3.5 text-[#00a896]" />
                          {post.sticker}
                        </div>
                      )}

                      {/* Post Actions */}
                      <div className="mt-3 flex items-center gap-2 border-t border-slate-100 pt-2.5">
                        <button
                          type="button"
                          onClick={() => handleLikePost(post)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <Heart className="h-3.5 w-3.5 text-rose-500" />
                          Me gusta ({post.likes ?? 0})
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            setOpenCommentsFor(commentsOpen ? null : post.id)
                          }
                          className="inline-flex items-center gap-1.5 rounded-xl bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-[#00a896]/10 hover:text-[#0d3b66]"
                        >
                          <MessageCircle className="h-3.5 w-3.5 text-[#00a896]" />
                          Comentar ({postComments.length})
                        </button>
                      </div>

                      {/* Comments & Sticker Replies */}
                      {commentsOpen && (
                        <div className="mt-3 space-y-2.5 rounded-2xl bg-slate-50 p-3 ring-1 ring-slate-200/70">
                          {postComments.length === 0 ? (
                            <p className="text-xs text-slate-500">
                              Sin comentarios todavía. ¡Envía el primer comentario o sticker!
                            </p>
                          ) : (
                            <div className="space-y-2">
                              {postComments.map((comment) => (
                                <div
                                  key={comment.id}
                                  className="rounded-xl bg-white p-2.5 shadow-2xs ring-1 ring-slate-200/60"
                                >
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="text-xs font-bold text-slate-900">
                                      {comment.author_name}
                                    </span>
                                    {comment.author_is_founder && <FounderBadge compact />}
                                    <RoleBadge role={comment.author_role} />
                                    <CareerBadge career={comment.author_career} />
                                  </div>
                                  <p className="mt-1 text-xs text-slate-700">
                                    {comment.text}
                                  </p>
                                  {comment.sticker && (
                                    <span className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-[#00a896]/12 px-2.5 py-0.5 text-[11px] font-semibold text-[#007f72]">
                                      <Sparkles className="h-3 w-3" />
                                      {comment.sticker}
                                    </span>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}

                          <form
                            onSubmit={(e) => handleSubmitComment(e, post.id)}
                            className="space-y-2 pt-1"
                          >
                            {commentSticker && (
                              <div className="inline-flex items-center gap-1 rounded-full bg-[#0d3b66]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#0d3b66]">
                                <span>{commentSticker}</span>
                                <button
                                  type="button"
                                  onClick={() => setCommentSticker('')}
                                  className="ml-1"
                                >
                                  <X className="h-3 w-3" />
                                </button>
                              </div>
                            )}

                            {showCommentStickers && (
                              <div className="flex flex-wrap gap-1 rounded-xl bg-white p-2 ring-1 ring-slate-200">
                                {STICKER_OPTIONS.map((sticker) => (
                                  <button
                                    key={sticker}
                                    type="button"
                                    onClick={() =>
                                      setCommentSticker(
                                        commentSticker === sticker ? '' : sticker,
                                      )
                                    }
                                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                                      commentSticker === sticker
                                        ? 'carrion-gradient text-white'
                                        : 'bg-slate-100 text-slate-700'
                                    }`}
                                  >
                                    {sticker}
                                  </button>
                                ))}
                              </div>
                            )}

                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setShowCommentStickers((prev) => !prev)}
                                title="Agregar sticker al comentario"
                                className="rounded-xl bg-white p-2 text-[#00a896] ring-1 ring-slate-200 hover:bg-slate-100"
                              >
                                <Sticker className="h-4 w-4" />
                              </button>
                              <input
                                type="text"
                                value={commentDraft}
                                onChange={(e) => setCommentDraft(e.target.value)}
                                placeholder="Escribe un comentario..."
                                className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-[#00a896] focus:outline-none"
                              />
                              <button
                                type="submit"
                                className="carrion-gradient rounded-xl px-3 py-2 text-xs font-bold text-white"
                              >
                                Enviar
                              </button>
                            </div>
                          </form>
                        </div>
                      )}
                    </article>
                  );
                })
              )}
            </section>
          </>
        )}

        {activeTab === 'rooms' && (
          <section className="space-y-3">
            {!activeRoom ? (
              <div className="rounded-3xl bg-white p-4 shadow-sm ring-1 ring-slate-200/80">
                <div className="mb-3 flex items-center gap-2">
                  <Users className="h-5 w-5 text-[#00a896]" />
                  <div>
                    <h2 className="text-base font-bold text-slate-900">
                      Salas en vivo por carrera
                    </h2>
                    <p className="text-xs text-slate-500">
                      Chatea en tiempo real con estudiantes y docentes de tu especialidad
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {CAREERS.map((roomName) => (
                    <button
                      key={roomName}
                      type="button"
                      onClick={() => setActiveRoom(roomName)}
                      className="flex items-center justify-between rounded-2xl border border-slate-200 bg-gradient-to-r from-[#0d3b66]/5 to-[#00a896]/10 p-4 text-left transition-all hover:border-[#00a896] hover:shadow-sm"
                    >
                      <div>
                        <h3 className="text-sm font-bold text-[#0d3b66]">{roomName}</h3>
                        <p className="mt-0.5 text-[11px] text-slate-600">
                          Sala activa • Stickers habilitados
                        </p>
                      </div>
                      <span className="carrion-gradient rounded-full px-3 py-1 text-[11px] font-bold text-white">
                        Entrar
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="rounded-3xl bg-white p-4 shadow-sm ring-1 ring-slate-200/80">
                <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-3">
                  <button
                    type="button"
                    onClick={() => setActiveRoom(null)}
                    className="inline-flex items-center gap-1 rounded-xl bg-slate-100 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-200"
                  >
                    <ChevronLeft className="h-4 w-4" />
                    Salas
                  </button>
                  <div className="text-right">
                    <h2 className="text-sm font-bold text-[#0d3b66]">
                      Sala {activeRoom}
                    </h2>
                    <p className="text-[11px] text-[#007f72]">En vivo</p>
                  </div>
                </div>

                <div className="mb-3 max-h-80 space-y-2.5 overflow-y-auto pr-1">
                  {roomMessages.length === 0 ? (
                    <p className="rounded-2xl bg-slate-50 py-8 text-center text-xs text-slate-500">
                      Nadie ha escrito en {activeRoom} todavía. ¡Inicia la conversación!
                    </p>
                  ) : (
                    roomMessages.map((msg) => (
                      <div
                        key={msg.id}
                        className="rounded-2xl bg-slate-50 p-3 ring-1 ring-slate-200/70"
                      >
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-bold text-slate-900">
                            {msg.author_name}
                          </span>
                          {msg.author_is_founder && <FounderBadge compact />}
                          <RoleBadge role={msg.author_role} />
                          <CareerBadge career={msg.author_career} />
                        </div>
                        <p className="mt-1 text-xs text-slate-800">{msg.text}</p>
                        {msg.sticker && (
                          <span className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-[#00a896]/12 px-2.5 py-0.5 text-[11px] font-semibold text-[#007f72]">
                            <Sparkles className="h-3 w-3" />
                            {msg.sticker}
                          </span>
                        )}
                      </div>
                    ))
                  )}
                </div>

                <form onSubmit={handleSendRoomMessage} className="space-y-2">
                  {roomSticker && (
                    <div className="inline-flex items-center gap-1 rounded-full bg-[#00a896]/12 px-2.5 py-0.5 text-[11px] font-semibold text-[#007f72]">
                      <span>{roomSticker}</span>
                      <button type="button" onClick={() => setRoomSticker('')}>
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  )}

                  {showRoomStickers && (
                    <div className="flex flex-wrap gap-1 rounded-xl bg-slate-50 p-2 ring-1 ring-slate-200">
                      {STICKER_OPTIONS.map((sticker) => (
                        <button
                          key={sticker}
                          type="button"
                          onClick={() =>
                            setRoomSticker(roomSticker === sticker ? '' : sticker)
                          }
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            roomSticker === sticker
                              ? 'carrion-gradient text-white'
                              : 'bg-white text-slate-700 ring-1 ring-slate-200'
                          }`}
                        >
                          {sticker}
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setShowRoomStickers((prev) => !prev)}
                      className="rounded-xl bg-slate-100 p-2.5 text-[#00a896] hover:bg-slate-200"
                    >
                      <Sticker className="h-4 w-4" />
                    </button>
                    <input
                      type="text"
                      value={roomDraft}
                      onChange={(e) => setRoomDraft(e.target.value)}
                      placeholder={`Mensaje en ${activeRoom}...`}
                      className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-900 focus:border-[#00a896] focus:bg-white focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="carrion-gradient rounded-xl px-4 py-2.5 text-xs font-bold text-white"
                    >
                      Enviar
                    </button>
                  </div>
                </form>
              </div>
            )}
          </section>
        )}

        {activeTab === 'profile' && (
          <section className="space-y-4">
            {/* User Profile Card */}
            <div className="overflow-hidden rounded-3xl bg-white shadow-sm ring-1 ring-slate-200/80">
              <div className="carrion-gradient h-20 w-full" />
              <div className="px-5 pb-5">
                <div className="-mt-10 mb-3 flex items-end justify-between">
                  <div className="carrion-gradient flex h-20 w-20 items-center justify-center rounded-2xl border-4 border-white text-xl font-extrabold text-white shadow-md">
                    {getInitials(profile.full_name)}
                  </div>
                  {profile.is_founder && <FounderBadge />}
                </div>

                <h2 className="text-lg font-extrabold text-slate-900">
                  {profile.full_name}
                </h2>
                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                  <RoleBadge role={profile.role} />
                  <CareerBadge career={profile.career} />
                </div>

                <div className="mt-4 grid grid-cols-2 gap-2.5 rounded-2xl bg-slate-50 p-3 text-xs">
                  <div>
                    <p className="text-[11px] font-medium text-slate-400">
                      Código Institucional
                    </p>
                    <p className="font-bold text-slate-800">{profile.student_code}</p>
                  </div>
                  <div>
                    <p className="text-[11px] font-medium text-slate-400">Contacto</p>
                    <p className="truncate font-semibold text-slate-800">
                      {profile.contact_info}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onSignOut}
                  className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl border border-rose-200 bg-rose-50 py-2.5 text-xs font-bold text-rose-700 hover:bg-rose-100"
                >
                  <LogOut className="h-4 w-4" />
                  Cerrar sesión
                </button>
              </div>
            </div>

            {/* Founder-only Admin Monitor */}
            {profile.is_founder && <AdminMonitor />}

            {/* Acerca de Comunidad Carrión */}
            <div className="rounded-3xl bg-white p-4 shadow-sm ring-1 ring-slate-200/80">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#0d3b66]/10 text-[#0d3b66]">
                  <Info className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Acerca de Comunidad Carrión
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">
                    Red social interactiva exclusiva para estudiantes y docentes del
                    Instituto Carrión (Lima, Perú). Un espacio seguro para compartir
                    opiniones, resolver dudas por carrera y enviar stickers académicos.
                  </p>
                  <p className="mt-2 text-xs font-bold text-[#0d3b66]">
                    Creado por Fredy Silva
                  </p>
                </div>
              </div>
            </div>
          </section>
        )}
      </main>

      {/* Fixed Bottom Mobile Navigation Bar */}
      <nav className="fixed bottom-0 left-0 right-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur-md safe-bottom">
        <div className="mx-auto grid max-w-2xl grid-cols-3">
          {(
            [
              { key: 'wall', label: 'Muro', icon: MessageSquareText },
              { key: 'rooms', label: 'Salas', icon: Users },
              { key: 'profile', label: 'Perfil', icon: UserIcon },
            ] as const
          ).map(({ key, label, icon: Icon }) => {
            const active = activeTab === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setActiveTab(key)}
                className={`flex flex-col items-center justify-center gap-0.5 py-2.5 text-[11px] font-semibold transition-colors ${
                  active ? 'text-[#0d3b66]' : 'text-slate-400 hover:text-slate-600'
                }`}
              >
                <div
                  className={`rounded-full px-3 py-1 transition-all ${
                    active ? 'bg-[#00a896]/15 text-[#0d3b66]' : ''
                  }`}
                >
                  <Icon className="h-5 w-5" />
                </div>
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
