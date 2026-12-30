# Delivery limits for short product films: sourced facts

Checked 2026-12-30. Source type is Official (platform or regulator), Standard, or Third-party.
Quotes come from the opened page unless the row says EXCERPT ONLY (seen in a search index, not on the live page).
"Derived" means my arithmetic. UNKNOWN means I found no page that states it.

## Read first: conflicts and gaps
1. **X duration.** The Help Center says 140 s for non-Premium. X's developer docs say 20 minutes. Gate on 140 s.
2. **X dimensions and fps.** Help (web upload): 1920x1200 / 1200x1900, 40 fps. Developer docs: 1280x1024, 60 fps. A 1080x1920 file is 20 px taller than the Help limit. 720x1280 at 30 fps is the developer docs' recommended portrait size and frame rate.
3. **X muted autoplay.** Current Help confirms autoplay but does not say "muted".
4. **YouTube loudness.** No LUFS target on the YouTube Help pages opened. -14 is third-party.
5. **Safe zones are ad guidance.** Meta, TikTok and YouTube numbers below are for ads. Organic UI may differ.
6. **AES TD1008 excludes video.** It says it is not intended for sound-with-picture content.
7. **Minimum text size in video.** No platform number found. Apple's figure is for app UI; BBC's is for subtitles.

## 1. X organic video (non-Premium)
| Fact | Value | Source type | URL | Quote |
|---|---|---|---|---|
| Max duration | 140 s | Official | https://help.x.com/en/using-x/x-videos | "you can still upload videos up to 140 seconds long with a maximum file size of 512MB" |
| Max duration, API (conflict) | 0.5 s to 20 min | Official (developer) | https://docs.x.com/x-api/media/quickstart/best-practices | "0.5 seconds–20 minutes 512 MB" |
| Max file size | 512 MB | Official | https://help.x.com/en/using-x/x-videos | "maximum file size of 512MB" |
| Resolution, web | 32x32 to 1920x1200 (and 1200x1900) | Official | https://help.x.com/en/using-x/x-videos | "Maximum resolution: 1920 x 1200 (and 1200 x 1900)" |
| Resolution, API | 32x32 to 1280x1024 | Official (developer) | https://docs.x.com/x-api/media/quickstart/best-practices | "must be between 32x32 and 1280x1024" |
| Playback without subscription | 720p | Official (developer) | https://docs.x.com/x-api/media/quickstart/best-practices | "Unsubscribed users can upload a 720p video and get a 720p playback" |
| Aspect, web | 1:2.39 to 2.39:1 | Official | https://help.x.com/en/using-x/x-videos | "1:2.39 - 2.39:1 range (inclusive)" |
| Aspect, API | 1:3 to 3:1; 16:9 or 1:1 recommended | Official (developer) | https://docs.x.com/x-api/media/quickstart/best-practices | "must be between 1:3 and 3:1" |
| Frame rate | 40 max (web); 60 max (API) | Official | https://help.x.com/en/using-x/x-videos ; https://docs.x.com/x-api/media/quickstart/best-practices | "Maximum frame rate: 40 fps" / "must be 60 FPS or less" |
| Bitrate | 25 Mbps max (web); 5,000 kbps minimum recommended (API) | Official | https://help.x.com/en/using-x/x-videos ; https://docs.x.com/x-api/media/quickstart/best-practices | "Maximum bitrate: 25 Mbps" / "Minimum Video Bitrate: 5,000 kbps" |
| Codecs | H.264 High, AAC LC, YUV 4:2:0 | Official (developer) | https://docs.x.com/x-api/media/quickstart/best-practices | "Video Codec: H264 High Profile"; "Audio Codec: AAC LC" |
| Feed autoplay | On by default | Official | https://help.x.com/en/using-x/x-videos | "native videos and GIFs will autoplay" |
| Sound starts on tap | Yes, at launch of autoplay | Official (old blog) | https://blog.x.com/en/company/introducing-a-more-seamless-video-experience-with-autoplay | "Once you tap the video, sound will turn on" |
| Autoplay is muted | Yes in 2015; current wording UNKNOWN | Official, EXCERPT ONLY (body no longer renders) | https://blog.x.com/en_us/a/2015/introducing-autoplay-video-and-a-new-standard-for-viewability | "will begin to automatically play while muted" |
| Exception: Vertical Video Ads | Sound on by default | Official | https://business.x.com/en/products/vertical-video-ads | "Vertical Video Ads are sound-on by default" |

## 2. YouTube Shorts and upload encoding
| Fact | Value | Source type | URL | Quote |
|---|---|---|---|---|
| Shorts max length | 3 min (180 s) | Official | https://support.google.com/youtube/answer/15424877?hl=en | "square or vertical aspect ratio up to three minutes in length will be categorized as Shorts" |
| Shorts aspect | Square or vertical; 9:16 advised | Official | https://support.google.com/youtube/answer/15424877?hl=en ; https://blog.youtube/creator-and-artist-stories/your-guide-to-getting-started-with-youtube-shorts | "Film in a 9:16 aspect ratio (vertical)" |
| Copyright trap | Over 1 min with an active claim: blocked globally | Official | https://support.google.com/youtube/answer/15424877?hl=en | "will be blocked globally on YouTube" |
| 1080p SDR bitrate | 8 Mbps (24/25/30); 12 Mbps (48/50/60) | Official | https://support.google.com/youtube/answer/1722171?hl=en | "1080p, 8 Mbps, 12 Mbps" (table row) |
| Container and codec | MP4, H.264 High, progressive, 4:2:0, moov at front | Official | https://support.google.com/youtube/answer/1722171?hl=en | "moov atom at the front of the file (Fast Start)" |
| Audio | AAC-LC, Opus or Eclipsa; 48 kHz; stereo 384 kbps | Official | https://support.google.com/youtube/answer/1722171?hl=en | "Sample rate: 48kHz" |
| Colour space | BT.709 for SDR | Official | https://support.google.com/youtube/answer/1722171?hl=en | "YouTube recommends BT.709 as the standard color space for SDR uploads" |
| Loudness target | UNKNOWN officially | Official pages give none | https://support.google.com/youtube/answer/1722171?hl=en | (codec, sample rate and bitrate only) |
| Stable volume | On by default, not on all videos | Official | https://support.google.com/youtube/answer/14106294?hl=en | "By default, stable volume is turned on" |
| Playback reference | -14 LUFS; quieter videos not raised | Third-party (MeterPlugs, 2019) | https://meterplugs.com/blog/2019/09/18/youtube-changes-loudness-reference-to-14-lufs.html | "YouTube quietly changed their playback reference level to -14 LUFS" |
| Vertical ad safe zone at 1080x1920 | Top 288, bottom 672, left 48, right 192 px | Official PNG, measured | https://support.google.com/google-ads/answer/13547298?hl=en (links youtubesafezoneoverlay_vertical_final.png) | "ensure important elements like your logo, product, supers, and others are within the red safe area" |

## 3. Instagram Reels
| Fact | Value | Source type | URL | Quote |
|---|---|---|---|---|
| Organic length | 3 s to 3 min | Official | https://about.instagram.com/blog/tips-and-tricks/how-to-make-instagram-reels | "Reels can be anywhere from 3 seconds to 3 minutes long" |
| Longer organic reels | Up to 20 min | Official, EXCERPT ONLY | https://about.instagram.com/features/reels | "You can record and edit videos up to 20 minutes with Instagram Reels" |
| Recommendation limit | 3 min | Official | https://creators.instagram.com/faq | "We recommend videos to unconnected audiences that are 3 minutes or less" |
| Minimum fps and resolution | 30 fps; 720 px | Official | https://help.instagram.com/1038071743007909 | "minimum frame rate of 30 FPS (frames per second) and minimum resolution of 720 pixels" |
| Aspect range | 1.91:1 to 9:16 | Official | https://help.instagram.com/1038071743007909 | "aspect ratio between 1.91:1 and 9:16" |
| Ads: duration and size | 0 s to 15 min; 4 GB | Official | https://www.facebook.com/business/ads-guide/update/video/instagram-reels | "Video Duration: 0 seconds to 15 minutes" |
| Ads: recommended resolution | 1440x2560, 9:16 | Official | https://www.facebook.com/business/ads-guide/update/video/instagram-reels | "Resolution: 1440 x 2560 pixels" |
| Ads: codec | H.264, AAC stereo 128 kbps+ | Official | https://www.facebook.com/business/ads-guide/update/video/instagram-reels | "H.264 compression, square pixels, fixed frame rate, progressive scan" |
| Ads: safe zone | Top 14%, bottom 35%, sides 6% each | Official | https://www.facebook.com/business/ads-guide/update/video/instagram-reels | "at least 14% of the top, 35% of the bottom, and 6% on each side" |
| Same, at 1080x1920 | Top 269, bottom 672, sides 65 px | Derived | https://www.facebook.com/business/ads-guide/update/video/instagram-reels | (arithmetic) |
| Ads with a disclaimer | Bottom 40% clear | Official | https://www.facebook.com/business/help/980593475366490 | "leave the bottom 40% of your ad free from text, logos" |

## 4. TikTok
| Fact | Value | Source type | URL | Quote |
|---|---|---|---|---|
| Organic length | Upload 60 min; in-app recording 10 min | Official | https://support.tiktok.com/en/using-tiktok/creating-videos/camera-tools | "Videos you upload in TikTok can be up to 60 minutes long" |
| Organic minimum resolution | UNKNOWN | n/a | n/a | n/a |
| Ads: length | Up to 10 min (Non-Spark) | Official | https://ads.tiktok.com/resources/help/article/tiktok-auction-in-feed-ads | "up to 10 minutes" |
| Ads: length (conflict) | 5 to 60 s | Official policy page, EXCERPT ONLY | https://ads.tiktok.com/resources/help/article/tiktok-ads-policy-ad-format-and-functionality?lang=en | "minimum of 5 seconds, and a maximum of 60 seconds" |
| Ads: minimum size | 9:16 540x960; 1:1 640x640; 16:9 960x540 | Official | https://ads.tiktok.com/resources/help/article/tiktok-auction-in-feed-ads | "9:16, more than or equal to 540*960px" |
| Ads: file size and bitrate | 500 MB max; 516 kbps min | Official | https://ads.tiktok.com/resources/help/article/tiktok-auction-in-feed-ads | "Less than or equal to 500 MB"; "More than or equal to 516 kbps" |
| Recommended resolution | 720p or higher | Official | https://ads.tiktok.com/help/article/creative-best-practices | "at least 720P resolution" |
| Safe zone on 720x1280 canvas | Top 160, bottom 440, sides 80; extra 120-wide right column over the bottom 720 | Official overlay file (In-Feed Standard LTR zip) | https://ads.tiktok.com/resources/help/article/tiktok-auction-in-feed-ads | Numbers printed on Feed.png: 160, 440, 80, 120, 720 |
| Same, at 1080x1920 | Top 240, bottom 660, sides 120; right 300 from y=840 down | Derived and pixel-measured | https://ads.tiktok.com/resources/help/article/tiktok-auction-in-feed-ads | (1.5x scale; edges matched) |
| Caveat | Varies with caption length and add-ons | Official | https://ads.tiktok.com/resources/help/article/tiktok-auction-in-feed-ads | "determined by the dimension (vertical, horizontal, or square), ad caption length, and any additional formats" |
| Organic safe zone | Concept only, no numbers in the text | Official | https://www.tiktok.com/creator-academy/en/article/optimize-video-layout | "Keep your text, subtitles, overlays, and subjects within the safe zone" |

**Derived cross-platform box at 1080x1920 (Meta + TikTok + YouTube ads):** x 120 to 888, y 288 to 1248; below y=840 keep x under 780.

## 5. Text legibility and reading speed
| Fact | Value | Source type | URL | Quote |
|---|---|---|---|---|
| Minimum text size in video | UNKNOWN | n/a | n/a | Meta says only "large enough type size" |
| iOS text size | Default 17 pt, minimum 11 pt | Official (Apple, app UI) | https://developer.apple.com/design/human-interface-guidelines/typography | "Follow the recommended default and minimum text sizes for each platform" |
| 11 pt in a 1080-wide video | About 30 px | Derived (393 pt wide phone, full width) | n/a | 11 x 1080 / 393 |
| BBC subtitle line height, 9:16 | 3.9% to 4.5% of height (75 to 86 px at 1920) | Broadcaster guideline; px derived | https://www.bbc.co.uk/accessibility/forproducts/guides/subtitles/ | "range 3.9% to 4.5% of the active video height for 9:16" |
| BBC subtitle line height, 16:9 and 1:1 | 7% to 8% of height (76 to 86 px at 1080) | Broadcaster guideline; px derived | https://www.bbc.co.uk/accessibility/forproducts/guides/subtitles/ | "range 7% to 8% of the active video height" |
| BBC font size, 9:16 | About 3.5% of height (67 px at 1920) | Broadcaster guideline; px derived | https://www.bbc.co.uk/accessibility/forproducts/guides/subtitles/ | "approximately 3.5% of the height of the root container" |
| BBC reading speed | 160 to 180 wpm | Broadcaster guideline | https://www.bbc.co.uk/accessibility/forproducts/guides/subtitles/ | "recommended subtitle speed is 160-180 words-per-minute" |
| BBC minimum time | About 0.3 s per word | Broadcaster guideline | https://www.bbc.co.uk/accessibility/forproducts/guides/subtitles/ | "around 0.3 seconds per word (e.g. 1.2 seconds for a 4-word subtitle)" |
| Netflix reading speed | 20 cps adult; 17 cps children (US English) | Official (Netflix spec) | https://partnerhelp.netflixstudios.com/hc/en-us/articles/217350977-English-USA-Timed-Text-Style-Guide | "Up to 20 characters per second" |
| Netflix line length | 42 characters; 2 lines max | Official (Netflix spec) | same as above ; https://partnerhelp.netflixstudios.com/hc/en-us/articles/215758617-Timed-Text-Style-Guide-General-Requirements | "42 characters per line"; "2 lines maximum" |
| Netflix event duration | 5/6 s min; 7 s max | Official (Netflix spec) | https://partnerhelp.netflixstudios.com/hc/en-us/articles/215758617-Timed-Text-Style-Guide-General-Requirements | "Minimum duration: 5/6 (five-sixths) of a second per subtitle event" |
| TikTok text pace | 5 to 10 words per second (300 to 600 wpm, far above BBC) | Official (ads) | https://ads.tiktok.com/help/article/creative-best-practices | "displaying 5-10 words per second when using text" |
| Contrast, normal text (AA) | 4.5:1 | Standard (WCAG 2.2 SC 1.4.3) | https://www.w3.org/TR/WCAG22/ | "contrast ratio of at least 4.5:1" |
| Contrast, large text (AA) | 3:1 | Standard (WCAG 2.2 SC 1.4.3) | https://www.w3.org/TR/WCAG22/ | "Large-scale text and images of large-scale text have a contrast ratio of at least 3:1" |
| Large text | 18 pt, or 14 pt bold | Standard (WCAG 2.2) | https://www.w3.org/TR/WCAG22/ | "at least 18 point or 14 point bold" |

## 6. Flashing (WCAG 2.3.1, Level A)
| Fact | Value | Source type | URL | Quote |
|---|---|---|---|---|
| Flash rate | No more than 3 in any 1 s | Standard | https://www.w3.org/WAI/WCAG22/Understanding/three-flashes-or-below-threshold.html | "flashes more than three times in any one second period" |
| General flash | Opposing luminance changes of 10% or more, darker image below 0.80 | Standard | https://www.w3.org/TR/WCAG22/ | "10% or more of the maximum relative luminance (1.0)" |
| Area exception | Under 25% of any 10 degree visual field | Standard | https://www.w3.org/TR/WCAG22/ | "25% of any 10 degree visual field on the screen" |
| Area in pixels | 341x256 CSS px block = 87,296 CSS px | W3C explanatory note | https://www.w3.org/WAI/WCAG22/Understanding/three-flashes-or-below-threshold.html | "a flashing area of 87,296 CSS pixels" |
| Test scale | Largest viewing size | W3C explanatory note | same as above | "the video should be analyzed for risks at full screen" |

## 7. Loudness and true peak
| Fact | Value | Source type | URL | Quote |
|---|---|---|---|---|
| EBU R 128 programme loudness | -23.0 LUFS (±0.2 LU measurement tolerance) | Standard (broadcast) | https://tech.ebu.ch/docs/r/r128.pdf | "normalised to a Target Level of −23.0 LUFS" |
| EBU R 128 true peak | -1 dBTP max | Standard | https://tech.ebu.ch/docs/r/r128.pdf | "shall not exceed −1 dBTP" |
| EBU s1, short-form ads and promos | -23 LUFS; short-term max -18 LUFS; LRA not used | Standard | https://tech.ebu.ch/docs/r/r128s1.pdf | "Short-term Loudness Level ... shall not exceed −18.0 LUFS" |
| EBU s2, streaming interim | -20 to -16 LUFS allowed | Standard | https://tech.ebu.ch/docs/r/r128s2.pdf | "in the range of −20.0 to −16.0 LUFS" |
| Spotify playback and master target | -14 LUFS integrated | Official (music) | https://support.spotify.com/us/artists/article/loudness-normalization/ | "Target the loudness level of your master at -14dB integrated LUFS" |
| Spotify true peak | Below -1 dBTP; below -2 if louder than -14 | Official (music) | https://support.spotify.com/us/artists/article/loudness-normalization/ | "Keep it below -1dB TP (True Peak) max" |
| AES TD1008 true peak | -1 dBTP at lossy codec input | Technical document (audio-only) | https://aes.org/wp-content/uploads/2026/10/20210924_TD1008_v3.13.pdf | "Maximum True Peak level not exceed -1 dBTP at the codec input" |
| AES TD1008 scope | Not for video | Technical document | https://aes.org/wp-content/uploads/2026/10/20210924_TD1008_v3.13.pdf | "Is not intended for sound-with-picture content" |
| -14 LUFS for social video | Convention, not a published platform rule | Third-party | see YouTube row in topic 2 | X, Instagram, TikTok targets: UNKNOWN (not searched individually) |

## 8. Hook window
| Fact | Value | Source type | URL | Quote |
|---|---|---|---|---|
| Meta, Reels | First 2 s | Official | https://www.facebook.com/business/learn/lessons/create-fb-ig-reels | "Grab attention in the first 2 seconds with a bold visual or unexpected moment" |
| Meta, Instagram video ads | Brand and message in first 3 s | Official | https://www.facebook.com/business/help/188534925073536 | "Feature your brand and key message within the first 3 seconds" |
| TikTok ads | Proposition in 3 s; hook in 6 s | Official | https://ads.tiktok.com/help/article/creative-best-practices | "introduce your proposition in the first 3 seconds, prioritize the first 6 seconds" |
| X ads | Movement in first few seconds; brand in 3 s; captions for sound-off | Official | https://business.x.com/en/advertising/creative-best-practices | "Include your branding within the first 3 seconds for stronger brand recall" |
| YouTube ads | Brand visible in first 5 s | Official (US, July 2026) | https://support.google.com/google-ads/answer/18061165?hl=en | "brand visualized in the first 5 seconds drives 4% higher conversions on average" |
| YouTube Shorts | First few seconds (no number) | Official | https://blog.youtube/creator-and-artist-stories/your-guide-to-getting-started-with-youtube-shorts | "Capture attention in the first few seconds to prevent viewers from scrolling" |

These are recommendations, mostly for ads. None is an upload requirement.

## 9. AI labels, Creative Commons and truthful demos
| Fact | Value | Source type | URL | Quote |
|---|---|---|---|---|
| YouTube | Must disclose realistic AI-generated or altered content | Official | https://support.google.com/youtube/answer/14328491?hl=en | "We require creators to disclose AI-generated or altered content that seems realistic" |
| TikTok | Must label realistic AI images, audio and video | Official | https://support.tiktok.com/en/using-tiktok/creating-videos/ai-generated-content | "require creators to label all AI-generated content that contains realistic images, audio, and video" |
| Meta | Must disclose photorealistic AI video or realistic audio in organic posts; cartoons and animation exempt | Official | https://transparency.meta.com/enforcement/taking-action/transparency-for-ai-generated-media | "We require people to disclose when they post organic content containing a photorealistic image or video" |
| X | Bans deceptive, harmful manipulated media; no general AI-label duty in this policy | Official | https://help.x.com/en/rules-and-policies/authenticity | "You may not share inauthentic media ... that may result in widespread confusion on public issues" |
| CC BY 4.0 | Credit, licence link, note changes | Official (Creative Commons) | https://creativecommons.org/licenses/by/4.0/ | "give appropriate credit, provide a link to the license, and indicate if changes were made" |
| FTC: demos | Must truthfully show what the product does | Official (FTC staff blog) | https://www.ftc.gov/business-guidance/blog/2014/01/less-meets-eye | "the visual must be a truthful representation of what it can do" |
| FTC: special effects | Allowed unless they misrepresent the product | Official (FTC release) | https://www.ftc.gov/node/44134 | "advertisers can’t use them to misrepresent what a product can do" |
| Undisclosed mock-ups | Deceptive when passed off as a real demo | US Supreme Court, 380 U.S. 374 (1965) | https://www.law.cornell.edu/supremecourt/text/380/374 | "undisclosed use of a plexiglass substitute for sandpaper was an additional material misrepresentation" |

A specific FTC rule on simulated software or UI demos: UNKNOWN. Requiring a "simulated" label is an inference from the mock-up case, not a quoted rule.
