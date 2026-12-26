import { getSettings, listAffiliates } from '../db.js';
import { getValidYoutubeAccessToken } from './uploaders/youtube.js';

export interface RepliedCommentSummary {
  platform: 'youtube' | 'tiktok';
  commentId: string;
  author: string;
  commentText: string;
  replyText: string;
  posted: boolean;
}

export interface AutoReplyPlatformResult {
  platform: 'youtube' | 'tiktok';
  status: 'ok' | 'skipped' | 'error';
  message: string;
  replies: RepliedCommentSummary[];
}

function buildLocalIndonesianReply(commentText: string, author: string, affiliateUrl?: string): string {
  const lower = commentText.toLowerCase();
  const cleanAuthor = author && author.length < 24 ? author.replace(/^@/, '') : 'kak';

  if (
    affiliateUrl &&
    (lower.includes('link') || lower.includes('beli') || lower.includes('dimana') || lower.includes('di mana') || lower.includes('produk') || lower.includes('rekomendasi') || lower.includes('harga'))
  ) {
    return `Halo ${cleanAuthor}! Untuk rekomendasi produknya bisa langsung cek link di deskripsi video/bio ya. Terima kasih sudah mampir!`;
  }
  if (lower.includes('?') || lower.includes('gimana') || lower.includes('bagaimana') || lower.includes('kenapa') || lower.includes('cara')) {
    return `Pertanyaan bagus nih ${cleanAuthor}! Nanti kita bahas lebih detail lagi di video berikutnya ya. Jangan lupa follow/subscribe biar nggak ketinggalan!`;
  }
  if (lower.includes('keren') || lower.includes('bagus') || lower.includes('mantap') || lower.includes('bermanfaat') || lower.includes('suka') || lower.includes('lucu')) {
    return `Makasih banyak dukungannya ya ${cleanAuthor}! Semoga bermanfaat dan nantikan cerita edukasi seru lainnya tiap hari.`;
  }
  return `Terima kasih sudah komentar ya ${cleanAuthor}! Kalau ada topik seru yang mau dibahas berikutnya, tulis saja di komentar.`;
}

export async function generateSmartReply(options: {
  commentText: string;
  author: string;
  platform: 'youtube' | 'tiktok';
  videoContext?: string;
}): Promise<string> {
  const settings = getSettings();
  const activeAff = listAffiliates().find((a) => a.active);
  const apiKey = settings.geminiApiKey?.trim();

  if (apiKey) {
    try {
      const prompt = `Kamu adalah admin kreator video animasi edukasi Indonesia yang ramah, natural, dan hangat (channel ${settings.channelHandle || '@ToonFlowID'}).
Balas komentar penonton ${options.platform === 'youtube' ? 'YouTube Shorts' : 'TikTok'} berikut ini:
- Nama penonton: ${options.author}
- Komentar: "${options.commentText}"
${options.videoContext ? `- Konteks video: ${options.videoContext}` : ''}
${activeAff ? `- Info affiliate (HANYA sebut cek deskripsi/bio jika penonton memang menanyakan produk/link/beli/rekomendasi, jangan spam): ${activeAff.name} (${activeAff.url})` : ''}

Aturan WAJIB:
- Bahasa Indonesia santai, sopan, hangat seperti kreator asli (maksimal 1–2 kalimat pendek, maks 180 karakter).
- Jangan menyinggung bahwa kamu adalah AI/bot.
- Hindari huruf kapital berlebihan atau spam emoji.
- Jika komentar berupa pujian, ucapkan terima kasih dan ajak tonton video berikutnya.
- Jika komentar berupa pertanyaan, jawab singkat & akurat jika bisa.
- Kembalikan HANYA teks balasannya saja tanpa tanda kutip.`;

      const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.7, maxOutputTokens: 120 },
        }),
        signal: AbortSignal.timeout(15000),
      });
      if (res.ok) {
        const data: any = await res.json();
        const text = String(data?.candidates?.[0]?.content?.parts?.[0]?.text || '')
          .replace(/^["']|["']$/g, '')
          .trim()
          .slice(0, 260);
        if (text.length >= 6) return text;
      }
    } catch {
      // fall through to local reply
    }
  }

  return buildLocalIndonesianReply(options.commentText, options.author, activeAff?.url);
}

export async function autoReplyYouTubeComments(
  repliedIds: Set<string>,
  options?: { dryRun?: boolean; maxReplies?: number }
): Promise<AutoReplyPlatformResult> {
  const dryRun = Boolean(options?.dryRun);
  const maxReplies = options?.maxReplies ?? 10;
  const settings = getSettings();

  if (!settings.youtubeRefreshToken && !settings.youtubeAccessToken) {
    return {
      platform: 'youtube',
      status: 'skipped',
      message: 'YouTube belum terhubung OAuth.',
      replies: [],
    };
  }

  try {
    const accessToken = await getValidYoutubeAccessToken();

    // 1. Get authenticated channel ID
    const chRes = await fetch('https://www.googleapis.com/youtube/v3/channels?part=id,snippet&mine=true', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const chData: any = await chRes.json();
    if (!chRes.ok || !chData?.items?.[0]?.id) {
      throw new Error(`Gagal membaca channel YouTube (${chRes.status}): ${JSON.stringify(chData)}`);
    }
    const myChannelId: string = chData.items[0].id;
    const myChannelTitle: string = chData.items[0].snippet?.title || 'Channel';

    // 2. Fetch latest comment threads across all channel videos
    const listUrl =
      `https://www.googleapis.com/youtube/v3/commentThreads?part=snippet,replies` +
      `&allThreadsRelatedToChannelId=${encodeURIComponent(myChannelId)}&maxResults=30&order=time`;
    const listRes = await fetch(listUrl, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const listData: any = await listRes.json();
    if (!listRes.ok) {
      const errMsg = JSON.stringify(listData);
      if (errMsg.includes('insufficientPermissions') || listRes.status === 403) {
        return {
          platform: 'youtube',
          status: 'error',
          message:
            'Izin balas komentar belum aktif (scope youtube.force-ssl). Klik Hubungkan ulang YouTube di http://localhost:3456 lalu update YOUTUBE_REFRESH_TOKEN di GitHub Secrets.',
          replies: [],
        };
      }
      throw new Error(`Gagal mengambil komentar YouTube (${listRes.status}): ${errMsg}`);
    }

    const items: any[] = Array.isArray(listData.items) ? listData.items : [];
    const replies: RepliedCommentSummary[] = [];

    for (const thread of items) {
      if (replies.length >= maxReplies) break;
      const top = thread?.snippet?.topLevelComment;
      const commentId: string = top?.id || '';
      const sn = top?.snippet;
      if (!commentId || !sn) continue;

      const authorChannelId: string = sn.authorChannelId?.value || '';
      const authorName: string = sn.authorDisplayName || 'penonton';
      const commentText: string = String(sn.textOriginal || sn.textDisplay || '').trim();
      if (!commentText) continue;

      // Skip own comments or already replied
      if (authorChannelId === myChannelId) continue;
      if (repliedIds.has(`yt:${commentId}`)) continue;

      const existingReplies: any[] = thread?.replies?.comments || [];
      const alreadyRepliedByUs = existingReplies.some(
        (rep) => rep?.snippet?.authorChannelId?.value === myChannelId
      );
      if (alreadyRepliedByUs) {
        repliedIds.add(`yt:${commentId}`);
        continue;
      }

      const replyText = await generateSmartReply({
        commentText,
        author: authorName,
        platform: 'youtube',
      });

      let posted = false;
      if (!dryRun) {
        const postRes = await fetch('https://www.googleapis.com/youtube/v3/comments?part=snippet', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            snippet: {
              parentId: commentId,
              textOriginal: replyText,
            },
          }),
        });
        if (!postRes.ok) {
          console.warn(`[autoReply YT] Gagal balas ${commentId} (${postRes.status}): ${await postRes.text()}`);
          continue;
        }
        posted = true;
        repliedIds.add(`yt:${commentId}`);
        // Polite anti-spam spacing between replies
        await new Promise((r) => setTimeout(r, 1500));
      }

      replies.push({
        platform: 'youtube',
        commentId,
        author: authorName,
        commentText,
        replyText,
        posted,
      });
    }

    return {
      platform: 'youtube',
      status: 'ok',
      message:
        replies.length === 0
          ? `Channel ${myChannelTitle}: belum ada komentar baru yang perlu dibalas (${items.length} komentar dicek).`
          : dryRun
          ? `[DRY-RUN] ${replies.length} balasan disiapkan untuk channel ${myChannelTitle}.`
          : `Berhasil membalas ${replies.length} komentar baru di channel ${myChannelTitle}!`,
      replies,
    };
  } catch (err) {
    return {
      platform: 'youtube',
      status: 'error',
      message: (err as Error).message,
      replies: [],
    };
  }
}

/**
 * Official TikTok Business API v1.3 comment auto-reply.
 * Note: Standard TikTok Developer Login Kit / Content Posting API does NOT expose comment replies;
 * TikTok requires a Business Account + Business API access token & business_id.
 */
export async function autoReplyTikTokBusinessComments(
  repliedIds: Set<string>,
  options?: { dryRun?: boolean; maxReplies?: number }
): Promise<AutoReplyPlatformResult> {
  const accessToken = (process.env.TIKTOK_BUSINESS_ACCESS_TOKEN || '').trim();
  const businessId = (process.env.TIKTOK_BUSINESS_ID || '').trim();
  const dryRun = Boolean(options?.dryRun);
  const maxReplies = options?.maxReplies ?? 10;

  if (!accessToken || !businessId) {
    return {
      platform: 'tiktok',
      status: 'skipped',
      message:
        'TikTok standar (Developer API) tidak membuka fitur balas komentar otomatis. Tambahkan secret TIKTOK_BUSINESS_ACCESS_TOKEN & TIKTOK_BUSINESS_ID (TikTok Business API) untuk mengaktifkan balas komentar otomatis TikTok.',
      replies: [],
    };
  }

  try {
    const vRes = await fetch(
      `https://business-api.tiktok.com/open_api/v1.3/business/video/list/?business_id=${encodeURIComponent(businessId)}&fields=["item_id","caption"]&max_count=10`,
      { headers: { 'Access-Token': accessToken } }
    );
    const vData: any = await vRes.json();
    if (!vRes.ok || vData.code !== 0) {
      throw new Error(`TikTok Business video/list gagal: ${JSON.stringify(vData)}`);
    }

    const videos: any[] = vData?.data?.videos || [];
    const replies: RepliedCommentSummary[] = [];

    for (const v of videos) {
      if (replies.length >= maxReplies) break;
      const itemId = String(v.item_id || '');
      if (!itemId) continue;

      const cRes = await fetch(
        `https://business-api.tiktok.com/open_api/v1.3/business/comment/list/?business_id=${encodeURIComponent(businessId)}&video_id=${encodeURIComponent(itemId)}&status=PUBLIC&max_count=20`,
        { headers: { 'Access-Token': accessToken } }
      );
      const cData: any = await cRes.json();
      if (!cRes.ok || cData.code !== 0) continue;

      const comments: any[] = cData?.data?.comments || [];
      for (const c of comments) {
        if (replies.length >= maxReplies) break;
        const commentId = String(c.comment_id || '');
        const text = String(c.text || '').trim();
        const author = String(c.username || 'kak');
        const replyCount = Number(c.replies || 0);
        if (!commentId || !text || replyCount > 0 || repliedIds.has(`tt:${commentId}`)) continue;

        const replyText = await generateSmartReply({
          commentText: text,
          author,
          platform: 'tiktok',
          videoContext: v.caption ? String(v.caption).slice(0, 140) : undefined,
        });

        let posted = false;
        if (!dryRun) {
          const rRes = await fetch('https://business-api.tiktok.com/open_api/v1.3/business/comment/reply/create/', {
            method: 'POST',
            headers: {
              'Access-Token': accessToken,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              business_id: businessId,
              video_id: itemId,
              comment_id: commentId,
              text: replyText,
            }),
          });
          const rData: any = await rRes.json();
          if (!rRes.ok || rData.code !== 0) continue;
          posted = true;
          repliedIds.add(`tt:${commentId}`);
          await new Promise((r) => setTimeout(r, 1500));
        }

        replies.push({
          platform: 'tiktok',
          commentId,
          author,
          commentText: text,
          replyText,
          posted,
        });
      }
    }

    return {
      platform: 'tiktok',
      status: 'ok',
      message:
        replies.length === 0
          ? 'TikTok Business: belum ada komentar baru yang perlu dibalas.'
          : dryRun
          ? `[DRY-RUN] ${replies.length} balasan TikTok disiapkan.`
          : `Berhasil membalas ${replies.length} komentar baru di TikTok!`,
      replies,
    };
  } catch (err) {
    return {
      platform: 'tiktok',
      status: 'error',
      message: (err as Error).message,
      replies: [],
    };
  }
}
