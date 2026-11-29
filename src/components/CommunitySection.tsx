import { Heart, ImagePlus, Loader2, MessageSquare, Send, Trash2, Users } from 'lucide-react';
import { type ChangeEvent, type FormEvent, useEffect, useRef, useState } from 'react';
import { UI_TEXT } from '../i18n/translations';
import { apiFetch } from '../lib/api';
import type { CommunityComment, CommunityPost, FarmerProfile, Language } from '../types/agri';

interface CommunitySectionProps {
  lang: Language;
  user: FarmerProfile | null;
  onOpenAuth: () => void;
}

const CROP_TAGS = ['All', 'General', 'Wheat', 'Paddy', 'Onion', 'Cotton', 'Soybean'];

export function CommunitySection({ lang, user, onOpenAuth }: CommunitySectionProps) {
  const t = UI_TEXT[lang];
  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [activeTag, setActiveTag] = useState('All');
  const [loading, setLoading] = useState(false);

  // New post form
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [cropTag, setCropTag] = useState('General');
  const [imageBase64, setImageBase64] = useState('');
  const [imageMimeType, setImageMimeType] = useState('image/jpeg');
  const [posting, setPosting] = useState(false);
  const [postError, setPostError] = useState('');
  const fileRef = useRef<HTMLInputElement | null>(null);

  // Comments drawer per post
  const [openCommentsFor, setOpenCommentsFor] = useState<string | null>(null);
  const [commentsMap, setCommentsMap] = useState<Record<string, CommunityComment[]>>({});
  const [commentInput, setCommentInput] = useState('');

  async function loadPosts(tag = activeTag) {
    setLoading(true);
    try {
      const res = await apiFetch<{ posts: CommunityPost[] }>(
        `/api/community/posts?tag=${encodeURIComponent(tag)}`
      );
      setPosts(res.posts || []);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadPosts(activeTag);
  }, [activeTag, user?.id]);

  function handleImagePick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setPostError(lang === 'hi' ? 'केवल JPG, PNG या WEBP फोटो अपलोड करें।' : 'Only JPG, PNG, or WEBP images allowed.');
      return;
    }
    setImageMimeType(file.type);
    const reader = new FileReader();
    reader.onload = () => setImageBase64(String(reader.result || ''));
    reader.readAsDataURL(file);
  }

  async function handleCreatePost(e: FormEvent) {
    e.preventDefault();
    if (!user) {
      onOpenAuth();
      return;
    }
    if (!title.trim() || !content.trim()) {
      setPostError(lang === 'hi' ? 'शीर्षक और विवरण लिखें।' : 'Please enter a title and description.');
      return;
    }
    setPosting(true);
    setPostError('');
    try {
      const res = await apiFetch<{ post: CommunityPost }>('/api/community/posts', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          content: content.trim(),
          crop_tag: cropTag,
          imageBase64,
          imageMimeType,
        }),
      });
      setPosts((prev) => [res.post, ...prev]);
      setTitle('');
      setContent('');
      setImageBase64('');
    } catch (err) {
      setPostError(err instanceof Error ? err.message : 'Failed to publish post.');
    } finally {
      setPosting(false);
    }
  }

  async function handleLike(postId: string) {
    if (!user) {
      onOpenAuth();
      return;
    }
    try {
      const res = await apiFetch<{ liked: boolean; likes_count: number }>(`/api/community/posts/${postId}/like`, {
        method: 'POST',
      });
      setPosts((prev) =>
        prev.map((p) => (p.id === postId ? { ...p, liked_by_me: res.liked, likes_count: res.likes_count } : p))
      );
    } catch {
      // ignore
    }
  }

  async function handleToggleComments(postId: string) {
    if (openCommentsFor === postId) {
      setOpenCommentsFor(null);
      return;
    }
    setOpenCommentsFor(postId);
    try {
      const res = await apiFetch<{ comments: CommunityComment[] }>(`/api/community/posts/${postId}/comments`);
      setCommentsMap((prev) => ({ ...prev, [postId]: res.comments || [] }));
    } catch {
      // ignore
    }
  }

  async function handleAddComment(e: FormEvent, postId: string) {
    e.preventDefault();
    if (!user) {
      onOpenAuth();
      return;
    }
    if (!commentInput.trim()) return;
    try {
      const res = await apiFetch<{ comment: CommunityComment }>(`/api/community/posts/${postId}/comments`, {
        method: 'POST',
        body: JSON.stringify({ content: commentInput.trim() }),
      });
      setCommentsMap((prev) => ({
        ...prev,
        [postId]: [...(prev[postId] || []), res.comment],
      }));
      setPosts((prev) =>
        prev.map((p) => (p.id === postId ? { ...p, comments_count: p.comments_count + 1 } : p))
      );
      setCommentInput('');
    } catch {
      // ignore
    }
  }

  async function handleDeletePost(postId: string) {
    try {
      await apiFetch(`/api/community/posts/${postId}`, { method: 'DELETE' });
      setPosts((prev) => prev.filter((p) => p.id !== postId));
    } catch {
      // ignore
    }
  }

  return (
    <section
      id="community"
      data-testid="community-section"
      className="scroll-mt-24 rounded-2xl border border-emerald-900/10 bg-white/95 shadow-md dark:border-white/10 dark:bg-[#142018]"
    >
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-emerald-900/10 p-6 dark:border-white/10">
        <div>
          <p className="text-xs font-bold tracking-wider text-emerald-700 dark:text-emerald-400">{t.communityKicker}</p>
          <h2 className="mt-1 text-2xl font-bold text-emerald-950 dark:text-emerald-50">{t.communityTitle}</h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{t.communityDesc}</p>
        </div>
        <div className="rounded-2xl bg-emerald-50 p-3 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300">
          <Users className="size-6" aria-hidden="true" />
        </div>
      </div>

      <div className="space-y-6 p-6">
        {/* Create Post Box */}
        <form
          onSubmit={handleCreatePost}
          className="space-y-3 rounded-2xl border border-emerald-900/10 bg-[#FAF8F3] p-4 dark:border-white/10 dark:bg-white/5"
        >
          <div className="flex flex-col gap-2.5 sm:flex-row">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={lang === 'hi' ? 'चर्चा का शीर्षक लिखें...' : 'Post title...'}
              data-testid="community-title-input"
              className="h-10 flex-1 rounded-xl border border-emerald-900/15 bg-white px-3.5 text-sm text-emerald-950 dark:border-white/15 dark:bg-[#0D1610] dark:text-emerald-50"
            />
            <select
              value={cropTag}
              onChange={(e) => setCropTag(e.target.value)}
              className="h-10 rounded-xl border border-emerald-900/15 bg-white px-3 text-xs font-medium text-emerald-950 dark:border-white/15 dark:bg-[#0D1610] dark:text-emerald-50"
            >
              {CROP_TAGS.filter((tag) => tag !== 'All').map((tag) => (
                <option key={tag} value={tag}>
                  {tag}
                </option>
              ))}
            </select>
          </div>

          <textarea
            rows={2}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder={
              lang === 'hi'
                ? 'अपना खेती अनुभव, समस्या या सुझाव साझा करें...'
                : 'Share your farming experience, question, or field tip...'
            }
            data-testid="community-content-input"
            className="w-full rounded-xl border border-emerald-900/15 bg-white p-3 text-sm text-emerald-950 dark:border-white/15 dark:bg-[#0D1610] dark:text-emerald-50"
          />

          {imageBase64 && (
            <div className="flex items-center gap-3">
              <img src={imageBase64} alt="Preview" className="h-16 w-24 rounded-lg object-cover" />
              <button
                type="button"
                onClick={() => setImageBase64('')}
                className="text-xs font-semibold text-red-600 underline"
              >
                {lang === 'hi' ? 'फोटो हटाएं' : 'Remove photo'}
              </button>
            </div>
          )}

          {postError && (
            <p className="text-xs font-medium text-red-700 dark:text-red-300">{postError}</p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <input
                ref={fileRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleImagePick}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-emerald-900/15 bg-white px-3 text-xs font-medium text-emerald-900 hover:bg-emerald-50 dark:border-white/15 dark:bg-[#0D1610] dark:text-emerald-100"
              >
                <ImagePlus className="size-4" />
                <span>{lang === 'hi' ? 'फोटो जोड़ें' : 'Attach Photo'}</span>
              </button>
            </div>

            <button
              type="submit"
              disabled={posting}
              data-testid="community-submit-btn"
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-emerald-700 px-5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
            >
              {posting ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-3.5" />}
              <span>{user ? (lang === 'hi' ? 'पोस्ट करें' : 'Publish Post') : lang === 'hi' ? 'पोस्ट के लिए लॉगिन करें' : 'Sign In to Post'}</span>
            </button>
          </div>
        </form>

        {/* Filter Chips */}
        <div className="flex flex-wrap gap-1.5">
          {CROP_TAGS.map((tag) => (
            <button
              key={tag}
              type="button"
              onClick={() => setActiveTag(tag)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                activeTag === tag
                  ? 'bg-emerald-700 text-white'
                  : 'bg-[#FAF8F3] text-emerald-900 hover:bg-emerald-900/5 dark:bg-white/5 dark:text-emerald-100'
              }`}
            >
              {tag}
            </button>
          ))}
        </div>

        {/* Posts List */}
        {loading && posts.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-500">Loading discussions...</div>
        ) : (
          <div className="space-y-4">
            {posts.map((post) => (
              <article
                key={post.id}
                data-testid={`community-post-${post.id}`}
                className="rounded-2xl border border-emerald-900/10 bg-white p-5 dark:border-white/10 dark:bg-[#0D1610]"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-bold text-emerald-900 dark:text-emerald-200">{post.author_name}</span>
                      {post.author_location && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{post.author_location}</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span>{post.crop_tag}</span>
                      <span aria-hidden="true">·</span>
                      <span>{new Date(post.created_at).toLocaleDateString()}</span>
                    </div>
                    <h3 className="mt-1.5 text-base font-bold text-emerald-950 dark:text-emerald-50">{post.title}</h3>
                  </div>

                  {user && user.id === post.user_id && (
                    <button
                      type="button"
                      onClick={() => void handleDeletePost(post.id)}
                      aria-label={`Delete ${post.title}`}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/30"
                    >
                      <Trash2 className="size-4" />
                    </button>
                  )}
                </div>

                <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-700 dark:text-slate-200">
                  {post.content}
                </p>

                {post.image_url && (
                  <img
                    src={post.image_url}
                    alt={post.title}
                    referrerPolicy="no-referrer"
                    className="mt-3 max-h-64 rounded-xl object-cover"
                  />
                )}

                <div className="mt-4 flex items-center gap-4 border-t border-emerald-900/10 pt-3 text-xs dark:border-white/10">
                  <button
                    type="button"
                    onClick={() => void handleLike(post.id)}
                    className={`inline-flex items-center gap-1.5 font-semibold transition-colors ${
                      post.liked_by_me ? 'text-rose-600' : 'text-slate-600 hover:text-rose-600 dark:text-slate-300'
                    }`}
                  >
                    <Heart className={`size-4 ${post.liked_by_me ? 'fill-current' : ''}`} />
                    <span className="font-mono-num">{post.likes_count}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleToggleComments(post.id)}
                    className="inline-flex items-center gap-1.5 font-semibold text-slate-600 hover:text-emerald-700 dark:text-slate-300"
                  >
                    <MessageSquare className="size-4" />
                    <span className="font-mono-num">{post.comments_count}</span>
                    <span>{lang === 'hi' ? 'टिप्पणियां' : 'Comments'}</span>
                  </button>
                </div>

                {openCommentsFor === post.id && (
                  <div className="mt-3 space-y-2.5 border-t border-emerald-900/10 pt-3 dark:border-white/10">
                    {(commentsMap[post.id] || []).map((c) => (
                      <div key={c.id} className="rounded-xl bg-[#FAF8F3] px-3 py-2 text-xs dark:bg-white/5">
                        <span className="font-bold text-emerald-900 dark:text-emerald-200">{c.author_name}: </span>
                        <span className="text-slate-700 dark:text-slate-200">{c.content}</span>
                      </div>
                    ))}

                    <form onSubmit={(e) => void handleAddComment(e, post.id)} className="flex gap-2">
                      <input
                        type="text"
                        value={commentInput}
                        onChange={(e) => setCommentInput(e.target.value)}
                        placeholder={lang === 'hi' ? 'टिप्पणी लिखें...' : 'Write a comment...'}
                        className="h-9 flex-1 rounded-lg border border-emerald-900/15 bg-white px-3 text-xs dark:border-white/15 dark:bg-[#142018]"
                      />
                      <button
                        type="submit"
                        className="h-9 rounded-lg bg-emerald-700 px-3 text-xs font-semibold text-white hover:bg-emerald-800"
                      >
                        {lang === 'hi' ? 'भेजें' : 'Reply'}
                      </button>
                    </form>
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
