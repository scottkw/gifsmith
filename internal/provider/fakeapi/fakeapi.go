// Package fakeapi is a fixture HTTP server that speaks the vendors' wire formats.
// Go tests use it through httptest; the -tags server build points every client
// at it for browser UAT. It never sees a real key.
package fakeapi

import (
	"bytes"
	"crypto/sha256"
	_ "embed" // the MP4 fixture
	"encoding/hex"
	"encoding/json"
	"fmt"
	"hash/fnv"
	"image"
	"image/color"
	"image/gif"
	"net/http"
	"path"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"
)

type Options struct {
	FinerDown   bool          // /finer/search answers like the real host does when it is down (530, Cloudflare 1033)
	SlowDelay   time.Duration // used by the "slow" scenario word (plan 02-03)
	ClipsDenied bool          // /giphy/v1/clips/* answer 403, as for a key GIPHY has not approved for Clips
	// Update drives /github/...: "" serves v9.9.0, "current" answers 404 (nothing published),
	// "tamper" serves v9.9.0 with a digest that does not match the download.
	Update string
}

const (
	finerTotal = 60
	giphyTotal = 60
	klipyTotal = 60
)

func Handler(o Options) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /finer/search", func(w http.ResponseWriter, r *http.Request) { finerSearch(w, r, o) })
	mux.HandleFunc("GET /giphy/v1/gifs/{kind}", func(w http.ResponseWriter, r *http.Request) { giphyGifs(w, r, o, false) })
	mux.HandleFunc("GET /giphy/v1/clips/{kind}", func(w http.ResponseWriter, r *http.Request) { giphyGifs(w, r, o, true) })
	mux.HandleFunc("GET /giphy/v1/gifs", giphyByID(o, false))
	mux.HandleFunc("GET /giphy/v1/content", giphyByID(o, true))
	mux.HandleFunc("GET /klipy/api/v1/{key}/gifs/{kind}", func(w http.ResponseWriter, r *http.Request) { klipyGifs(w, r, o) })
	mux.HandleFunc("GET /media/{file}", media)
	mux.HandleFunc("GET /github/repos/scottkw/gifsmith/releases/latest", func(w http.ResponseWriter, r *http.Request) { githubLatest(w, r, o) })
	mux.HandleFunc("GET /github/download/v9.9.0/Gifsmith-9.9.0-arm64.dmg", githubDMG)
	return mux
}

// fakeDMG is the fixture release asset: 1 MiB of deterministic bytes (not a real disk image;
// the server build's verifier is canned).
var fakeDMG = func() []byte {
	b := make([]byte, 1<<20)
	for i := range b {
		b[i] = byte(i * 7 % 251)
	}
	return b
}()

// githubLatest answers like GitHub's releases/latest: ETag "fixture-1", 304 on If-None-Match.
func githubLatest(w http.ResponseWriter, r *http.Request, o Options) {
	if o.Update == "current" {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusNotFound)
		_, _ = fmt.Fprint(w, `{"message":"Not Found","status":"404"}`)
		return
	}
	w.Header().Set("ETag", `"fixture-1"`)
	if r.Header.Get("If-None-Match") == `"fixture-1"` {
		w.WriteHeader(http.StatusNotModified)
		return
	}
	sum := sha256.Sum256(fakeDMG)
	if o.Update == "tamper" {
		sum = sha256.Sum256(fakeDMG[1:])
	}
	writeJSON(w, map[string]any{"tag_name": "v9.9.0", "draft": false, "prerelease": false, "assets": []map[string]any{{
		"name": "Gifsmith-9.9.0-arm64.dmg", "size": len(fakeDMG), "state": "uploaded",
		"digest":               "sha256:" + hex.EncodeToString(sum[:]),
		"browser_download_url": "http://" + r.Host + "/github/download/v9.9.0/Gifsmith-9.9.0-arm64.dmg",
	}}})
}

// githubDMG streams fakeDMG in 16 KiB chunks about 15 ms apart, so progress is visible.
func githubDMG(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/octet-stream")
	w.Header().Set("Content-Length", strconv.Itoa(len(fakeDMG)))
	f, _ := w.(http.Flusher)
	for b := fakeDMG; len(b) > 0; b = b[min(len(b), 16<<10):] {
		if _, err := w.Write(b[:min(len(b), 16<<10)]); err != nil {
			return
		}
		if f != nil {
			f.Flush()
		}
		select {
		case <-time.After(15 * time.Millisecond):
		case <-r.Context().Done():
			return
		}
	}
}

func finerSearch(w http.ResponseWriter, r *http.Request, o Options) {
	if o.FinerDown {
		w.Header().Set("Content-Type", "text/plain")
		w.WriteHeader(530)
		_, _ = fmt.Fprint(w, "error code: 1033")
		return
	}
	q := r.URL.Query()
	start, _ := strconv.Atoi(q.Get("start"))
	if Scenario(w, r, q.Get("q"), start <= 0, o) {
		return
	}
	size, err := strconv.Atoi(q.Get("size"))
	if err != nil || size <= 0 {
		size = 10
	}
	found := finerTotal
	if hasWord(q.Get("q"), "empty") {
		found = 0
	}
	type fields struct {
		Name   string `json:"name"`
		Text   string `json:"text"`
		Fileid string `json:"fileid"`
	}
	type result struct {
		ID     string `json:"id"`
		Fields fields `json:"fields"`
	}
	// Failing-media words: fileids whose /media/ file answers 500 or HTML (copy error rows).
	prefix := "office-"
	if hasWord(q.Get("q"), "brokenmedia") {
		prefix = "broken-"
	} else if hasWord(q.Get("q"), "htmlmedia") {
		prefix = "html-"
	} else if hasWord(q.Get("q"), "widemedia") { // 48x32 media (square crop)
		prefix = "wide-"
	} else if hasWord(q.Get("q"), "tallmedia") { // 32x48 media
		prefix = "tall-"
	}
	results := []result{}
	for n := max(start, 0) + 1; n <= found && len(results) < size; n++ {
		id := prefix + strconv.Itoa(n)
		results = append(results, result{ID: strconv.Itoa(n), Fields: fields{Name: id, Text: "Office moment " + strconv.Itoa(n), Fileid: id}})
	}
	writeJSON(w, map[string]any{"hits": map[string]int{"found": found, "start": start}, "results": results})
}

// giphyGifs serves /v1/gifs/{search,trending} and, with clips, /v1/clips/{search,trending}
// (clips_grid_picker-shaped: fixed_width, original GIF and 720p/480p/360p MP4 video assets). Scenario
// words are read from q and the key, so trending (no q) can be driven by a key such as "ratelimit-key".
func giphyGifs(w http.ResponseWriter, r *http.Request, o Options, clips bool) {
	kind := r.PathValue("kind")
	if kind != "search" && kind != "trending" {
		http.NotFound(w, r)
		return
	}
	q := r.URL.Query()
	key := q.Get("api_key")
	if giphyRefused(w, o, key, q.Get("q"), clips) {
		return
	}
	offset, _ := strconv.Atoi(q.Get("offset"))
	words := q.Get("q") + " " + key
	if Scenario(w, r, words, offset <= 0, o) {
		return
	}
	limit, err := strconv.Atoi(q.Get("limit"))
	if err != nil || limit <= 0 {
		limit = 25
	}
	total := giphyTotal
	if hasWord(words, "empty") {
		total = 0
	}
	media := "http://" + r.Host + "/media/"
	// Non-default request parameters show in titles, so UAT can see what Go sent.
	tag := ""
	if r := q.Get("rating"); r != "" && r != "pg-13" {
		tag = "[rating=" + r + "] "
	}
	if l := q.Get("lang"); kind == "search" && l != "" && l != "en" {
		tag += "[lang=" + l + "] "
	}
	data := []giphyItem{}
	for n := max(offset, 0) + 1; n <= total && len(data) < limit; n++ {
		prefix := "giphy-"
		if clips {
			prefix = "clip-"
		}
		data = append(data, newGiphyItem(media, prefix+strconv.Itoa(n), n, tag, words, clips))
	}
	writeJSON(w, map[string]any{
		"data":       data,
		"pagination": map[string]int{"total_count": total, "count": len(data), "offset": offset},
		"meta":       map[string]any{"status": 200, "msg": "OK", "response_id": "fixture"},
	})
}

// giphyRefused writes GIPHY's answer to a key it does not accept, or to a Clips call by a key that is
// not approved for Clips, and reports whether it did.
func giphyRefused(w http.ResponseWriter, o Options, key, words string, clips bool) bool {
	status, msg := http.StatusUnauthorized, "Unauthorized"
	switch {
	// "revoked" stands for a stored key the vendor no longer accepts (S13 UAT).
	case key == "" || strings.HasPrefix(key, "bad") || hasWord(words, "revoked"):
		w.Header().Set("Retry-After", "0") // what the real host sends on 401
	case clips && o.ClipsDenied: // GIPHY does not document the unapproved-key status; 403 stands in
		status, msg = http.StatusForbidden, "Forbidden"
	default:
		return false
	}
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_, _ = fmt.Fprintf(w, `{"data": [], "meta": {"status": %d, "msg": "%s", "response_id": ""}}`, status, msg)
	return true
}

type giphyRendition struct {
	URL    string `json:"url"`
	Width  string `json:"width"` // strings, like the real wire format
	Height string `json:"height"`
	Size   string `json:"size"`
}

type giphyItem struct {
	Type   string                    `json:"type"`
	ID     string                    `json:"id"`
	Slug   string                    `json:"slug"`
	Title  string                    `json:"title"`
	URL    string                    `json:"url"`
	Source string                    `json:"source,omitempty"`
	Images map[string]giphyRendition `json:"images"`
	Video  map[string]any            `json:"video,omitempty"`
}

// newGiphyItem is item n under id, the same for search, trending and the lookup by ID.
func newGiphyItem(media, id string, n int, tag, words string, clips bool) giphyItem {
	if clips {
		return giphyItem{Type: "video", ID: id, Slug: "clip-" + id, Title: tag + "GIPHY clip " + strconv.Itoa(n), URL: "https://giphy.com/clips/clip-" + id, Images: map[string]giphyRendition{
			"fixed_width": {URL: media + id + "-200w.gif", Width: "200", Height: "112", Size: "1234"},
			"original":    {URL: media + id + ".gif", Width: "480", Height: "270", Size: "4321"},
		}, Video: map[string]any{"assets": clipAssets(media+id, hasWord(words, "no720"))}}
	}
	originalSize := "5678"
	if hasWord(words, "hugesize") { // over the 15 MB square crop limit
		originalSize = "16000000"
	}
	source := "" // odd items carry a source page, even ones none
	if n%2 == 1 {
		source = "https://example.org/source/" + id
	}
	return giphyItem{Type: "gif", ID: id, Slug: "moment-" + id, Title: tag + "GIPHY moment " + strconv.Itoa(n), URL: "https://giphy.com/gifs/moment-" + id, Source: source, Images: map[string]giphyRendition{
		"fixed_width":  {URL: media + id + "-200w.gif", Width: "200", Height: "200", Size: "1234"},
		"fixed_height": {URL: media + id + "-200h.gif", Width: "200", Height: "200", Size: "1234"},
		"original":     {URL: media + id + ".gif", Width: "480", Height: "480", Size: originalSize},
	}}
}

// giphyByID serves /v1/gifs?ids= and, with clips, /v1/content?ids=. It knows giphy-N (clips: clip-N)
// for any N from 1, plus flaky-N and slow-N, which load once their trouble is over, and answers in
// reverse order. Any other ID (gone-1) is left out. Words in the IDs: null (a null element),
// synthetic (200 with an empty response_id and no data), notfound (404 for the whole batch), flaky
// (500 the first time an ID is asked for), and those of Scenario. It refuses a rating.
func giphyByID(o Options, clips bool) http.HandlerFunc {
	var asked sync.Map // flaky IDs that have had their 500
	return func(w http.ResponseWriter, r *http.Request) {
		q := r.URL.Query()
		ids, key := q.Get("ids"), q.Get("api_key")
		if giphyRefused(w, o, key, ids, clips) {
			return
		}
		if q.Has("rating") { // a rating hides GIFs saved under another one
			http.Error(w, "fakeapi: a lookup by ID must not send rating", http.StatusInternalServerError)
			return
		}
		words := ids + " " + key
		if Scenario(w, r, words, true, o) {
			return
		}
		if hasWord(words, "notfound") {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusNotFound)
			_, _ = fmt.Fprint(w, `{"data": [], "meta": {"status": 404, "msg": "Not Found", "response_id": "fixture"}}`)
			return
		}
		if hasWord(words, "synthetic") {
			writeJSON(w, map[string]any{"data": []any{}, "meta": map[string]any{"status": 200, "msg": "OK", "response_id": ""}})
			return
		}
		list, failed := strings.Split(ids, ","), false
		for _, id := range list {
			if hasWord(id, "flaky") {
				_, seen := asked.LoadOrStore(id, true)
				failed = failed || !seen
			}
		}
		if failed {
			w.WriteHeader(http.StatusInternalServerError)
			return
		}
		limit, err := strconv.Atoi(q.Get("limit"))
		if err != nil || limit <= 0 {
			limit = 25
		}
		own := "giphy"
		if clips {
			own = "clip"
		}
		media := "http://" + r.Host + "/media/"
		data := []any{}
		for _, id := range slices.Backward(list) {
			if len(data) == limit {
				break
			}
			if hasWord(id, "null") {
				data = append(data, nil)
				continue
			}
			kind, num, _ := strings.Cut(id, "-")
			n, err := strconv.Atoi(num)
			if err == nil && n >= 1 && (kind == own || kind == "flaky" || kind == "slow") {
				data = append(data, newGiphyItem(media, id, n, "", words, clips))
			}
		}
		writeJSON(w, map[string]any{
			"data":       data,
			"pagination": map[string]int{"total_count": len(data), "count": len(data), "offset": 0},
			"meta":       map[string]any{"status": 200, "msg": "OK", "response_id": "fixture"},
		})
	}
}

// klipyGifs serves the native v1 search and trending routes (key in the path).
// Items 1 and 2 share the slug "klipy-dup" so a dedupe anywhere is visible end to end.
// Items 2 and 3 are ads: adjacent, and the first of them shares its slug with a plain item.
func klipyGifs(w http.ResponseWriter, r *http.Request, o Options) {
	kind := r.PathValue("kind")
	if kind != "search" && kind != "trending" {
		http.NotFound(w, r)
		return
	}
	key := r.PathValue("key")
	if strings.HasPrefix(key, "bad") || hasWord(r.URL.Query().Get("q"), "revoked") {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusNotFound) // what the real host sends for an invalid key
		_, _ = fmt.Fprint(w, `{"result":false,"errors":{"message":["The provided API key is invalid."]}}`)
		return
	}
	q := r.URL.Query()
	page, err := strconv.Atoi(q.Get("page"))
	if err != nil || page < 1 {
		page = 1
	}
	words := q.Get("q") + " " + key
	if Scenario(w, r, words, page == 1, o) {
		return
	}
	per, err := strconv.Atoi(q.Get("per_page"))
	if err != nil || per <= 0 {
		per = 24
	}
	total := klipyTotal
	if hasWord(words, "empty") {
		total = 0
	}
	type gifFile struct {
		URL    string `json:"url"`
		Width  int    `json:"width"`
		Height int    `json:"height"`
		Size   int    `json:"size"`
	}
	type item struct {
		ID    int64                         `json:"id"`
		Slug  string                        `json:"slug"`
		Title string                        `json:"title"`
		Type  string                        `json:"type"`
		Tags  []any                         `json:"tags"`
		File  map[string]map[string]gifFile `json:"file"`
	}
	media := "http://" + r.Host + "/media/"
	tag := "" // a non-default locale shows in titles, so UAT can see what Go sent
	if l := q.Get("locale"); l != "" && l != "us" {
		tag = "[locale=" + l + "] "
	}
	data := []item{}
	first := (page-1)*per + 1
	for n := first; n <= total && n < first+per; n++ {
		name := "klipy-" + strconv.Itoa(n)
		slug := name
		if n <= 2 {
			slug = "klipy-dup"
		}
		tags := []any{"funny", "cat"}
		if n == 3 { // an object element the client must skip without failing the page
			tags = []any{map[string]string{"name": "obj"}, "funny"}
		}
		typ := "gif"
		if n == 2 || n == 3 {
			typ = "ad"
		}
		data = append(data, item{ID: 8041071659142944 + int64(n), Slug: slug, Title: tag + "Klipy moment " + strconv.Itoa(n), Type: typ, Tags: tags, File: map[string]map[string]gifFile{
			"sm": {"gif": {URL: media + name + "-sm.gif", Width: 220, Height: 220, Size: 1234}},
			"md": {"gif": {URL: media + name + "-md.gif", Width: 320, Height: 320, Size: 3456}},
			"hd": {"gif": {URL: media + name + "-hd.gif", Width: 498, Height: 498, Size: 5678}},
		}})
	}
	writeJSON(w, map[string]any{"result": true, "data": map[string]any{
		"data": data, "current_page": page, "per_page": per, "has_next": page*per < total,
	}})
}

// clipAssets are a clip's MP4 renditions (no size, like the real wire format); no720 drops 720p.
func clipAssets(base string, no720 bool) map[string]map[string]string {
	a := map[string]map[string]string{
		"720p": {"url": base + "-720p.mp4", "width": "1280", "height": "720"},
		"480p": {"url": base + "-480p.mp4", "width": "854", "height": "480"},
		"360p": {"url": base + "-360p.mp4", "width": "640", "height": "360"},
	}
	if no720 {
		delete(a, "720p")
	}
	return a
}

func hasWord(q, word string) bool { return strings.Contains(strings.ToLower(q), word) }

// Scenario answers the vendor-neutral scenario words found in the query
// (case-insensitive) and reports whether it wrote the response. "empty" is
// per route because the zero-result body is vendor-specific.
//
//	ratelimit -> 429 + Retry-After: 120     noretry  -> 429 without Retry-After
//	slow      -> sleep o.SlowDelay, then normal   boom -> 500
//	blank     -> 200 with an empty body
//	pagelimit -> later pages 429 + Retry-After: 120; pageboom -> later pages 500
func Scenario(w http.ResponseWriter, r *http.Request, q string, firstPage bool, o Options) bool {
	switch {
	case hasWord(q, "pageboom"):
		if !firstPage {
			w.WriteHeader(http.StatusInternalServerError)
			return true
		}
	case hasWord(q, "pagelimit"):
		if !firstPage {
			w.Header().Set("Retry-After", "120")
			w.WriteHeader(http.StatusTooManyRequests)
			return true
		}
	case hasWord(q, "ratelimit"):
		w.Header().Set("Retry-After", "120")
		w.WriteHeader(http.StatusTooManyRequests)
		return true
	case hasWord(q, "noretry"):
		w.WriteHeader(http.StatusTooManyRequests)
		return true
	case hasWord(q, "boom"):
		w.WriteHeader(http.StatusInternalServerError)
		return true
	case hasWord(q, "blank"):
		w.WriteHeader(http.StatusOK)
		return true
	case hasWord(q, "slow"):
		select {
		case <-time.After(o.SlowDelay):
		case <-r.Context().Done(): // the client gave up; do not hold the handler
			return true
		}
	}
	return false
}

// mp4 is a 2-second H.264 clip with a tone, so UAT can see it play and check that it is muted.
//
//go:embed clip.mp4
var mp4 []byte

// media serves a tiny 2-frame animated GIF whose colour is derived from the file name, or for
// .mp4 names the clip fixture, with byte ranges (WebKit asks for them). Names starting "broken" answer 500; "html" an HTML page with 200.
// GIFs are 32x32; names starting "wide" are 48x32 and "tall" 32x48 (square crop fixtures).
func media(w http.ResponseWriter, r *http.Request) {
	file := r.PathValue("file")
	ext := path.Ext(file)
	name := strings.TrimSuffix(file, ext)
	if (ext != ".gif" && ext != ".mp4") || name == "" {
		http.NotFound(w, r)
		return
	}
	if strings.HasPrefix(name, "broken") {
		w.WriteHeader(http.StatusInternalServerError)
		return
	}
	if strings.HasPrefix(name, "html") {
		w.Header().Set("Content-Type", "text/html")
		_, _ = fmt.Fprint(w, "<html>error</html>")
		return
	}
	if ext == ".mp4" {
		w.Header().Set("Content-Type", "video/mp4")
		http.ServeContent(w, r, file, time.Time{}, bytes.NewReader(mp4))
		return
	}
	h := fnv.New32a()
	h.Write([]byte(name))
	sum := h.Sum32()
	c1 := color.RGBA{uint8(sum), uint8(sum >> 8), uint8(sum >> 16), 255}
	c2 := color.RGBA{255 - c1.R, 255 - c1.G, 255 - c1.B, 255}
	wd, ht := 32, 32
	if strings.HasPrefix(name, "wide") {
		wd = 48
	} else if strings.HasPrefix(name, "tall") {
		ht = 48
	}
	anim := &gif.GIF{}
	for _, fg := range []color.RGBA{c1, c2} {
		img := image.NewPaletted(image.Rect(0, 0, wd, ht), color.Palette{fg, color.White})
		for y := 12; y < 20; y++ { // a white bar so the frames differ visibly even for similar colours
			for x := 0; x < wd; x++ {
				img.SetColorIndex(x, y, 1)
			}
		}
		anim.Image = append(anim.Image, img)
		anim.Delay = append(anim.Delay, 50)
	}
	var buf bytes.Buffer
	if err := gif.EncodeAll(&buf, anim); err != nil {
		http.Error(w, "encode", http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "image/gif")
	_, _ = w.Write(buf.Bytes())
}

func writeJSON(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(v)
}
