//go:build darwin && !server

// Manual reference counting (cgo does not enable ARC).
#import <Cocoa/Cocoa.h>
#import <Carbon/Carbon.h>
#import <ApplicationServices/ApplicationServices.h>
#import <ServiceManagement/ServiceManagement.h>
#import <ImageIO/ImageIO.h>
#include <stdatomic.h>
#include <string.h>
#include "platform_darwin.h"

// Main-thread hop for AppKit window work. Same rationale as Wails mainthread_darwin.go:
// schedule on the main run loop in common modes, never dispatch_sync to the main queue
// (it stalls while a menu is tracking).
static void onMain(void (^block)(void)) {
    if ([NSThread isMainThread]) { block(); return; }
    dispatch_semaphore_t done = dispatch_semaphore_create(0);
    CFRunLoopRef loop = CFRunLoopGetMain();
    CFRunLoopPerformBlock(loop, kCFRunLoopCommonModes, ^{ block(); dispatch_semaphore_signal(done); });
    CFRunLoopWakeUp(loop);
    dispatch_semaphore_wait(done, DISPATCH_TIME_FOREVER);
    dispatch_release(done);
}

// Empty name = the user's general pasteboard; otherwise a private named one (tests).
// Pasteboard calls run on the caller's thread: NSPasteboard is an IPC client of the
// pasteboard server, and `go test` has no main run loop for onMain to hop to.
static NSPasteboard *pasteboard(const char *pbName) {
    if (pbName[0] == '\0') return [NSPasteboard generalPasteboard];
    return [NSPasteboard pasteboardWithName:[NSString stringWithUTF8String:pbName]];
}

int gsCopyFile(const char *pbName, const char *path) {
    BOOL ok = NO;
    @autoreleasepool {
        NSPasteboard *pb = pasteboard(pbName);
        [pb clearContents];
        ok = [pb writeObjects:@[[NSURL fileURLWithPath:[NSString stringWithUTF8String:path]]]];
    }
    return ok ? 1 : 0;
}

// Plain string (public.utf8-plain-text); the Go side rejects invalid UTF-8 and NUL first.
int gsCopyText(const char *pbName, const char *text) {
    BOOL ok = NO;
    @autoreleasepool {
        NSString *str = [NSString stringWithUTF8String:text];
        if (str == nil) return 0;
        NSPasteboard *pb = pasteboard(pbName);
        [pb clearContents];
        ok = [pb setString:str forType:NSPasteboardTypeString];
    }
    return ok ? 1 : 0;
}

// Caller frees; NULL when the pasteboard holds no string.
char *gsPasteboardString(const char *pbName) {
    char *out = NULL;
    @autoreleasepool {
        NSString *s = [pasteboard(pbName) stringForType:NSPasteboardTypeString];
        if (s != nil) out = strdup(s.UTF8String);
    }
    return out;
}

// First line "types:<space-separated pasteboard types>", then one file path per line.
// Caller frees.
char *gsPasteboardFileURLs(const char *pbName) {
    char *out = NULL;
    @autoreleasepool {
        NSPasteboard *pb = pasteboard(pbName);
        NSMutableArray *lines = [NSMutableArray array];
        [lines addObject:[@"types:" stringByAppendingString:[[pb types] componentsJoinedByString:@" "]]];
        NSArray *urls = [pb readObjectsForClasses:@[[NSURL class]]
                                          options:@{NSPasteboardURLReadingFileURLsOnlyKey: @YES}];
        for (NSURL *u in urls) [lines addObject:u.path];
        out = strdup([[lines componentsJoinedByString:@"\n"] UTF8String]);
    }
    return out;
}

void gsReleasePasteboard(const char *pbName) {
    @autoreleasepool { [pasteboard(pbName) releaseGlobally]; }
}

// A non-activating Wails panel never makes its WKWebView first responder, and the panel's
// keyDown: swallows keys when the window itself is first responder (research Pitfall 1).
// Wails' notch window does the same makeFirstResponder for immediate keyboard input.
static NSView *findWebView(NSView *v) {
    if ([v isKindOfClass:NSClassFromString(@"WKWebView")]) return v;
    for (NSView *sub in v.subviews) {
        NSView *found = findWebView(sub);
        if (found) return found;
    }
    return nil;
}

void gsFocusWebView(void *nsWindow) {
    onMain(^{
        NSWindow *w = (NSWindow *)nsWindow;
        NSView *wv = findWebView(w.contentView);
        if (wv) [w makeFirstResponder:wv];
    });
}

// Visible frame (minus menu bar and Dock) of the screen under the mouse, converted to Wails
// window coordinates: Y down from the top of the primary screen, as windowSetPosition expects.
void gsCursorScreenVisibleFrame(int *x, int *y, int *w, int *h) {
    onMain(^{
        NSPoint p = [NSEvent mouseLocation];
        NSScreen *screen = [NSScreen mainScreen];
        for (NSScreen *s in [NSScreen screens]) {
            if (NSMouseInRect(p, s.frame, NO)) { screen = s; break; }
        }
        // No screens during display reconfiguration or lid-closed; [screens][0] would throw and abort.
        NSScreen *primary = [[NSScreen screens] firstObject] ?: [NSScreen mainScreen];
        if (screen == nil || primary == nil) { *x = *y = *w = *h = 0; return; }
        NSRect vf = screen.visibleFrame;
        CGFloat primaryHeight = primary.frame.size.height;
        *x = (int)vf.origin.x;
        *y = (int)(primaryHeight - (vf.origin.y + vf.size.height));
        *w = (int)vf.size.width;
        *h = (int)vf.size.height;
    });
}

int gsAXTrusted(int prompt) {
    int trusted = 0;
    @autoreleasepool {
        NSDictionary *o = @{(__bridge NSString *)kAXTrustedCheckOptionPrompt: prompt ? @YES : @NO};
        trusted = AXIsProcessTrustedWithOptions((__bridge CFDictionaryRef)o) ? 1 : 0;
    }
    return trusted;
}

// A status read only: it registers and changes nothing.
int gsLoginItemNeedsApproval(void) {
    int needs = 0;
    @autoreleasepool {
        needs = SMAppService.mainAppService.status == SMAppServiceStatusRequiresApproval ? 1 : 0;
    }
    return needs;
}

// Key that types 'v' while ⌘ is held, so "Dvorak – QWERTY ⌘" resolves to the QWERTY key.
// Same TIS + UCKeyTranslate scan as Wails keyCodeForChar (global_shortcut_darwin.go).
// Main thread only: TIS calls off it trap (SIGTRAP in TISCopyCurrentKeyboardLayoutInputSource).
static CGKeyCode vKeyCode(void) {
    CGKeyCode found = kVK_ANSI_V;
    TISInputSourceRef src = TISCopyCurrentKeyboardLayoutInputSource();
    if (src == NULL) return found;
    CFDataRef data = (CFDataRef)TISGetInputSourceProperty(src, kTISPropertyUnicodeKeyLayoutData);
    if (data != NULL) {
        const UCKeyboardLayout *layout = (const UCKeyboardLayout *)CFDataGetBytePtr(data);
        UInt32 kbdType = LMGetKbdType();
        for (UInt16 code = 0; code < 128; code++) {
            UInt32 dead = 0;
            UniChar chars[4];
            UniCharCount len = 0;
            OSStatus st = UCKeyTranslate(layout, code, kUCKeyActionDown, (cmdKey >> 8) & 0xFF,
                                         kbdType, kUCKeyTranslateNoDeadKeysBit, &dead, 4, &len, chars);
            if (st == noErr && len == 1 && (chars[0] == 'v' || chars[0] == 'V')) { found = code; break; }
        }
    }
    CFRelease(src);
    return found;
}

// One ⌘V from a private source (its modifier state is independent of keys the user holds).
// Call only after the AX check, Hide and the paste delay.
int gsPostCmdV(void) {
    CGEventSourceRef src = CGEventSourceCreate(kCGEventSourceStatePrivate);
    if (src == NULL) return 0;
    __block CGKeyCode v;
    onMain(^{ v = vKeyCode(); });
    CGEventRef down = CGEventCreateKeyboardEvent(src, v, true);
    CGEventRef up = CGEventCreateKeyboardEvent(src, v, false);
    int ok = down != NULL && up != NULL;
    if (ok) {
        CGEventSetFlags(down, kCGEventFlagMaskCommand);
        CGEventSetFlags(up, kCGEventFlagMaskCommand);
        CGEventPost(kCGSessionEventTap, down);
        CGEventPost(kCGSessionEventTap, up);
    }
    if (down) CFRelease(down);
    if (up) CFRelease(up);
    CFRelease(src);
    return ok;
}

// Caller frees *bundleID and *name.
int gsFrontmostApp(int *pid, char **bundleID, char **name) {
    __block int ok = 0;
    onMain(^{ @autoreleasepool {
        NSRunningApplication *a = [[NSWorkspace sharedWorkspace] frontmostApplication];
        if (a == nil) return;
        *pid = a.processIdentifier;
        *bundleID = strdup(a.bundleIdentifier ? a.bundleIdentifier.UTF8String : "");
        *name = strdup(a.localizedName ? a.localizedName.UTF8String : "");
        ok = 1;
    }});
    return ok;
}

// Best effort: since macOS 14 activation is cooperative and may be declined.
int gsActivate(int pid) {
    __block int ok = 0;
    onMain(^{ @autoreleasepool {
        NSRunningApplication *a = [NSRunningApplication runningApplicationWithProcessIdentifier:pid];
        ok = (a != nil && [a activateWithOptions:0]) ? 1 : 0;
    }});
    return ok;
}

// 0 = follow the system (nil), 1 = Aqua, 2 = DarkAqua; app-wide, so both windows and their
// WKWebViews (prefers-color-scheme) follow it.
void gsSetAppearance(int mode) {
    onMain(^{ @autoreleasepool {
        NSAppearance *a = nil;
        if (mode == 1) a = [NSAppearance appearanceNamed:NSAppearanceNameAqua];
        if (mode == 2) a = [NSAppearance appearanceNamed:NSAppearanceNameDarkAqua];
        NSApp.appearance = a;
    }});
}

// "lang|region", strdup'd (the caller frees). NSLocale is thread-safe, so no main-thread hop.
char *gsSystemLocale(void) {
    @autoreleasepool {
        NSString *lang = NSLocale.preferredLanguages.firstObject ?: @"";
        NSString *region = NSLocale.currentLocale.countryCode ?: @"";
        return strdup([NSString stringWithFormat:@"%@|%@", lang, region].UTF8String);
    }
}

int gsOpenAXSettings(void) {
    __block int ok = 0;
    onMain(^{ @autoreleasepool {
        NSURL *u = [NSURL URLWithString:@"x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility"];
        ok = [[NSWorkspace sharedWorkspace] openURL:u] ? 1 : 0;
    }});
    return ok;
}

// Never called from tests: it opens a real browser.
int gsOpenURL(const char *url) {
    __block int ok = 0;
    NSString *s = [NSString stringWithUTF8String:url]; // copied before the block; Go frees url after return
    if (s == nil) return 0;
    onMain(^{ @autoreleasepool {
        NSURL *u = [NSURL URLWithString:s];
        ok = (u != nil && [[NSWorkspace sharedWorkspace] openURL:u]) ? 1 : 0;
    }});
    return ok;
}

// Never called from tests: it opens a Finder window.
int gsReveal(const char *path) {
    NSString *p = [NSString stringWithUTF8String:path]; // copied before the block; Go frees path after return
    if (p == nil) return 0;
    onMain(^{ @autoreleasepool {
        [[NSWorkspace sharedWorkspace] activateFileViewerSelectingURLs:@[[NSURL fileURLWithPath:p]]];
    }});
    return 1;
}

// Drag-out. Nothing here posts input: the drag session gets an event object made for it.

static double now(void) { return NSProcessInfo.processInfo.systemUptime; }

static atomic_int presses = 1; // counts left mouse-downs in our windows, so one press is told from the next

// The monitor is installed by the first call: only presses after that one have to differ from its own.
int gsPress(void) {
    __block int press = 0;
    onMain(^{ @autoreleasepool {
        static dispatch_once_t once;
        dispatch_once(&once, ^{
            [NSEvent addLocalMonitorForEventsMatchingMask:NSEventMaskLeftMouseDown handler:^NSEvent *(NSEvent *e) {
                atomic_fetch_add(&presses, 1);
                return e;
            }];
        });
        if (NSEvent.pressedMouseButtons & 1) press = atomic_load(&presses);
    }});
    return press;
}

void gsEndPress(void) { atomic_fetch_add(&presses, 1); }

@interface GSDragSource : NSObject <NSDraggingSource> {
@public
    NSWindow *panel;
    dispatch_semaphore_t done;
    // Main thread only, except result, which is read after done is signalled.
    BOOL began, left, ended;
    NSDragOperation result;
}
@end

@implementation GSDragSource
// Copy only: a target can neither move nor delete the file. Nothing inside the app takes it.
- (NSDragOperation)draggingSession:(NSDraggingSession *)s sourceOperationMaskForDraggingContext:(NSDraggingContext)c {
    return c == NSDraggingContextOutsideApplication ? NSDragOperationCopy : NSDragOperationNone;
}
- (BOOL)ignoreModifierKeysForDraggingSession:(NSDraggingSession *)s { return YES; }
- (void)leaveAt:(NSPoint)p {
    if (left || ended || NSPointInRect(p, panel.frame)) return;
    left = YES;
    [panel orderOut:nil];
}
- (void)draggingSession:(NSDraggingSession *)s willBeginAtPoint:(NSPoint)p {
    began = YES;
    [self leaveAt:p];
}
- (void)draggingSession:(NSDraggingSession *)s movedToPoint:(NSPoint)p { [self leaveAt:p]; }
- (void)draggingSession:(NSDraggingSession *)s endedAtPoint:(NSPoint)p operation:(NSDragOperation)op {
    if (ended) return; // given up on already
    result = op;
    ended = YES;
    dispatch_semaphore_signal(done);
}
@end

// The first frame of a GIF, still; nil for anything else (the caller takes the file icon).
static NSImage *firstFrame(NSString *path) {
    if (![path.pathExtension isEqualToString:@"gif"]) return nil;
    CGImageSourceRef src = CGImageSourceCreateWithURL((CFURLRef)[NSURL fileURLWithPath:path], NULL);
    if (src == NULL) return nil;
    CGImageRef frame = CGImageSourceCreateThumbnailAtIndex(src, 0, (CFDictionaryRef)@{
        (NSString *)kCGImageSourceCreateThumbnailFromImageAlways: @YES,
        (NSString *)kCGImageSourceThumbnailMaxPixelSize: @192,
    });
    CFRelease(src);
    if (frame == NULL) return nil;
    NSImage *image = [[[NSImage alloc] initWithCGImage:frame size:NSZeroSize] autorelease];
    CGImageRelease(frame);
    return image;
}

// Main thread.
static int startSession(GSDragSource *src, NSString *path, NSImage *image, int press) {
    NSWindow *w = src->panel;
    if (!(NSEvent.pressedMouseButtons & 1) || atomic_load(&presses) != press) return gsDragReleased;
    if (!w.isVisible) return gsDragHidden;
    if (image == nil) image = [NSWorkspace.sharedWorkspace iconForFile:path];
    NSSize size = image.size;
    CGFloat longest = MAX(size.width, size.height);
    NSView *view = w.contentView;
    if (longest <= 0 || view == nil) return gsDragFailed;
    size = NSMakeSize(size.width * 96 / longest, size.height * 96 / longest);
    NSEvent *event = [NSEvent mouseEventWithType:NSEventTypeLeftMouseDragged
                                        location:w.mouseLocationOutsideOfEventStream
                                   modifierFlags:0
                                       timestamp:now()
                                    windowNumber:w.windowNumber
                                         context:nil
                                     eventNumber:0
                                      clickCount:1
                                        pressure:1.0];
    NSPoint p = [view convertPoint:event.locationInWindow fromView:nil];
    NSDraggingItem *item = [[[NSDraggingItem alloc] initWithPasteboardWriter:[NSURL fileURLWithPath:path]] autorelease];
    [item setDraggingFrame:NSMakeRect(p.x - size.width / 2, p.y - size.height / 2, size.width, size.height) contents:image];
    return [view beginDraggingSessionWithItems:@[item] event:event source:src] ? gsDragRunning : gsDragFailed;
}

int gsDragStart(void *nsWindow, const char *cpath, int press, void **drag) {
    __block int code = gsDragFailed;
    @autoreleasepool {
        NSString *path = [NSString stringWithUTF8String:cpath];
        if (path == nil) return gsDragFailed;
        NSImage *image = firstFrame(path);
        // The source is never released: AppKit may message it after we gave up on it.
        GSDragSource *src = [[GSDragSource alloc] init];
        src->done = dispatch_semaphore_create(0);
        onMain(^{ @autoreleasepool {
            // The app may have quit and freed the panel since the caller read its pointer.
            if ([NSApp.windows indexOfObjectIdenticalTo:(id)nsWindow] == NSNotFound) return;
            src->panel = [(NSWindow *)nsWindow retain];
            @try {
                code = startSession(src, path, image, press);
            } @catch (NSException *e) {
                src->ended = YES;
            }
        }});
        if (code == gsDragRunning) *drag = src;
    }
    return code;
}

// Gives up on a session that reports no end: 1 s after the button is up if it never began, 10 s
// after if it did (a slow target or the slide back).
int gsDragWait(void *drag) {
    GSDragSource *src = (GSDragSource *)drag;
    double upSince = 0;
    while (dispatch_semaphore_wait(src->done, dispatch_time(DISPATCH_TIME_NOW, 250 * NSEC_PER_MSEC)) != 0) {
        __block BOOL down = NO, began = NO;
        onMain(^{ down = NSEvent.pressedMouseButtons & 1; began = src->began; });
        if (down) upSince = 0;
        else if (upSince == 0) upSince = now();
        if (upSince == 0 || now() - upSince <= (began ? 10 : 1)) continue;
        __block BOOL lost = NO;
        onMain(^{ lost = !src->ended; src->ended = YES; });
        if (lost) return gsDragFailed;
    }
    return src->result == NSDragOperationNone ? gsDragCancelled : gsDragDropped;
}
