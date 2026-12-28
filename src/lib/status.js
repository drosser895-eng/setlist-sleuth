/** What each video status means for its artist, in plain words. */
export function statusOf(video) {
  const why = video.statusReason;
  switch (video.status) {
    case 'uploading': return { tone: 'wait', name: 'Not finished', text: `${Math.floor((video.receivedBytes / video.sizeBytes) * 100)}% has arrived. Pick the same file again to carry on.` };
    case 'processing': return { tone: 'wait', name: 'Getting ready', text: "We're making versions for fast and slow connections. You can close this page." };
    case 'review': return { tone: 'wait', name: 'Being checked', text: "A person looks at everyone's first video before it goes public. After that, yours go straight up. You can already watch it yourself." };
    case 'live': return { tone: 'good', name: 'Live', text: 'Everyone can watch it.' };
    case 'failed': return { tone: 'bad', name: "Didn't work", text: why ?? "We couldn't read this file. Export it as an MP4 and upload it again." };
    case 'rejected': return { tone: 'bad', name: 'Not accepted', text: why ?? "This video doesn't fit our terms, so it won't go public." };
    default: return { tone: 'bad', name: 'Taken down', text: why ?? 'This video was taken down because it broke our terms.' };
  }
}
