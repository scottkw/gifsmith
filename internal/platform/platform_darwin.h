int gsCopyFile(const char *pbName, const char *path);
int gsCopyText(const char *pbName, const char *text);
char *gsPasteboardString(const char *pbName);
int gsOpenURL(const char *url);
int gsReveal(const char *path);
char *gsPasteboardFileURLs(const char *pbName);
void gsReleasePasteboard(const char *pbName);
void gsFocusWebView(void *nsWindow);
void gsCursorScreenVisibleFrame(int *x, int *y, int *w, int *h);
int gsAXTrusted(int prompt);
int gsLoginItemNeedsApproval(void);
int gsPostCmdV(void);
int gsFrontmostApp(int *pid, char **bundleID, char **name);
int gsActivate(int pid);
int gsOpenAXSettings(void);
void gsSetAppearance(int mode);
char *gsSystemLocale(void);

// Drag-out. gsDragStart and gsDragWait: any thread but the main one.
// Both answer with these codes; gsDragRunning comes from gsDragStart only.
enum { gsDragFailed, gsDragRunning, gsDragReleased, gsDragHidden, gsDragCancelled, gsDragDropped };
int gsPress(void);
void gsEndPress(void);
int gsDragStart(void *nsWindow, const char *path, int press, void **drag); // sets *drag only for gsDragRunning
int gsDragWait(void *drag); // blocks until the drag has ended
