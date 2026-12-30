//go:build dragspike

// Every function may be called from any thread; window work hops to the main thread.
enum { DSFailed, DSReleased, DSHidden, DSCancelled, DSDropped };      // dsDrag results
enum { DSEventSynthesized, DSEventMouseDown, DSEventCurrent };        // dsDrag event variants
enum { DSLeaveOrderOut, DSLeaveTransparent, DSLeaveStay };            // dsDrag panel variants

void dsLog(const char *line);
void dsInstall(void);
int dsMouseDowns(void);
long dsClipboardCount(void);
void dsLogPanel(void *nsWindow, const char *when);
void dsResetPanel(void *nsWindow);
int dsDrag(void *nsWindow, const char *path, int mouseDowns, int eventVariant, int leaveVariant);
