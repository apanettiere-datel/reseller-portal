import { Container } from '@/components/elements/container'

type ResellerPricingDocsSectionProps = {
  embedded?: boolean
}

type TrainingVideo = {
  title: string
  summary: string
  youtubeId: string
}

function DownloadButton({ href, fileName }: { href: string; fileName: string }) {
  return (
    <a
      href={href}
      download={fileName}
      className="inline-flex items-center justify-center rounded-full border border-[#0e7c86] bg-[#0e7c86] px-5 py-2 text-sm font-semibold text-white transition hover:border-[#0b6670] hover:bg-[#0b6670]"
    >
      Download PDF
    </a>
  )
}

function PdfCard({
  title,
  summary,
  filePath,
  fileName,
}: {
  title: string
  summary: string
  filePath: string
  fileName: string
}) {
  return (
    <article className="rounded-xl border border-[#d7e4ee] bg-[#f8fbfe] p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-[#123458]">{title}</h2>
          <p className="mt-2 text-sm/6 text-[#4f6781]">{summary}</p>
          <p className="mt-3 text-xs font-semibold tracking-wide text-[#123458] uppercase">File: {fileName}</p>
        </div>
        <DownloadButton href={filePath} fileName={fileName} />
      </div>

      <div className="mt-4 overflow-hidden rounded-lg border border-[#d7e4ee] bg-white">
        <iframe src={`${filePath}#view=FitH`} title={title} className="h-[26rem] w-full" />
      </div>
    </article>
  )
}

function VideoCard({ video }: { video: TrainingVideo }) {
  return (
    <article className="rounded-xl border border-[#d7e4ee] bg-[#f8fbfe] p-4">
      <h3 className="text-base font-semibold text-[#123458]">{video.title}</h3>
      <p className="mt-1 text-sm/6 text-[#4f6781]">{video.summary}</p>
      <div className="mt-3 overflow-hidden rounded-lg border border-[#d7e4ee] bg-black/5">
        {video.youtubeId ? (
          <iframe
            src={`https://www.youtube.com/embed/${video.youtubeId}`}
            title={video.title}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowFullScreen
            className="aspect-video w-full"
          />
        ) : (
          <div className="flex aspect-video items-center justify-center px-4 text-center text-sm text-[#4f6781]">
            Add a YouTube video ID in `.env.local` to embed this training video.
          </div>
        )}
      </div>
    </article>
  )
}

export function ResellerPricingDocsSection({ embedded = false }: ResellerPricingDocsSectionProps = {}) {
  const videos: TrainingVideo[] = [
    {
      title: 'Reseller Dashboard Walkthrough',
      summary: 'Portal navigation, usage reports, pricing calculator, and customer site access.',
      youtubeId: String(process.env.NEXT_PUBLIC_TRAINING_VIDEO_1_ID ?? '').trim(),
    },
    {
      title: 'Pricing Calculator Deep Dive',
      summary: 'How to estimate bundles, storage, transcription, and premium partner baseline costs.',
      youtubeId: String(process.env.NEXT_PUBLIC_TRAINING_VIDEO_2_ID ?? '').trim(),
    },
    {
      title: 'Login as Customer Workflow',
      summary: 'How to safely generate short-lived customer access tokens and troubleshoot handoff.',
      youtubeId: String(process.env.NEXT_PUBLIC_TRAINING_VIDEO_3_ID ?? '').trim(),
    },
  ]

  const content = (
    <div className="w-full rounded-2xl border border-[#d7e4ee] bg-white p-8 shadow-[0_8px_24px_rgb(18_52_88/10%)]">
      <h1 className="text-3xl font-semibold tracking-tight text-[#015596] sm:text-4xl">Training and Documentation</h1>
      <p className="mt-4 max-w-4xl text-base/7 text-[#4f6781]">
        Training hub for reseller operations. Review documentation directly on-page, download source PDFs, and watch training videos.
      </p>

      <div className="mt-8 space-y-6">
        <PdfCard
          title="DATEL CloudSWEET Pricing"
          summary="Per-domain reporting and recording tiers, storage blocks, transcription rates, and real-time/sentiment add-ons."
          filePath="/docs/DATEL_CloudSWEET_Pricing.pdf"
          fileName="DATEL_CloudSWEET_Pricing.pdf"
        />

        <PdfCard
          title="Premium Partner Program"
          summary="Premium partner baseline terms: minimum domains, per-domain monthly pricing, and reseller aggregate call-record usage charges."
          filePath="/docs/Premium_Partner.pdf"
          fileName="Premium_Partner.pdf"
        />
      </div>

      <div className="mt-10">
        <h2 className="text-2xl font-semibold tracking-tight text-[#015596]">Training Videos</h2>
        <p className="mt-2 text-sm/6 text-[#4f6781]">
          Centralized onboarding and feature walkthroughs for reseller admins.
        </p>
        <div className="mt-4 grid gap-5 lg:grid-cols-3">
          {videos.map((video) => (
            <VideoCard key={video.title} video={video} />
          ))}
        </div>
      </div>
    </div>
  )

  if (embedded) {
    return content
  }

  return (
    <section className="py-16">
      <Container>{content}</Container>
    </section>
  )
}
