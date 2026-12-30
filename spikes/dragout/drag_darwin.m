//go:build dragspike

// Manual reference counting (cgo does not enable ARC).
#import <Cocoa/Cocoa.h>
#import <ImageIO/ImageIO.h>
#include <stdatomic.h>
#include <stdio.h>
#include <sys/time.h>
#include <time.h>
#include "drag_darwin.h"

// One write per line with a millisecond clock, so Go and Objective-C lines interleave correctly.
void dsLog(const char *line) {
    struct timeval tv;
    struct tm tm;
    char clock[16];
    gettimeofday(&tv, NULL);
    localtime_r(&tv.tv_sec, &tm);
    strftime(clock, sizeof clock, "%H:%M:%S", &tm);
    fprintf(stderr, "%s.%03d %s\n", clock, (int)(tv.tv_usec / 1000), line);
}

static void L(NSString *fmt, ...) NS_FORMAT_FUNCTION(1, 2);
static void L(NSString *fmt, ...) {
    va_list args;
    va_start(args, fmt);
    NSString *s = [[NSString alloc] initWithFormat:fmt arguments:args];
    va_end(args);
    dsLog(s.UTF8String);
    [s release];
}

static double now(void) { return NSProcessInfo.processInfo.systemUptime; }

// Same hop as internal/platform/platform_darwin.m: main run loop, common modes (menus and drags included).
static void onMain(void (^block)(void)) {
    if ([NSThread isMainThread]) { block(); return; }
    dispatch_semaphore_t done = dispatch_semaphore_create(0);
    CFRunLoopRef loop = CFRunLoopGetMain();
    CFRunLoopPerformBlock(loop, kCFRunLoopCommonModes, ^{ block(); dispatch_semaphore_signal(done); });
    CFRunLoopWakeUp(loop);
    dispatch_semaphore_wait(done, DISPATCH_TIME_FOREVER);
    dispatch_release(done);
}

static atomic_int mouseDowns;
static NSEvent *lastMouseDown; // retained; main thread only

int dsMouseDowns(void) { return atomic_load(&mouseDowns); }

void dsInstall(void) {
    onMain(^{ @autoreleasepool {
        L(@"macOS %@", NSProcessInfo.processInfo.operatingSystemVersionString);
        [NSEvent addLocalMonitorForEventsMatchingMask:NSEventMaskLeftMouseDown handler:^NSEvent *(NSEvent *e) {
            atomic_fetch_add(&mouseDowns, 1);
            [e retain];
            [lastMouseDown release];
            lastMouseDown = e;
            return e;
        }];
    }});
}

// The change count only, never the contents: equal before and after a drag means the clipboard was left alone.
long dsClipboardCount(void) {
    @autoreleasepool { return NSPasteboard.generalPasteboard.changeCount; }
}

void dsLogPanel(void *nsWindow, const char *when) {
    onMain(^{ @autoreleasepool {
        NSWindow *w = (NSWindow *)nsWindow;
        L(@"panel %s: visible=%d key=%d alpha=%.1f ignoresMouse=%d appActive=%d", when, w.isVisible, w.isKeyWindow,
          w.alphaValue, w.ignoresMouseEvents, NSApp.isActive);
    }});
}

// Undoes the transparent variant; harmless after the others.
void dsResetPanel(void *nsWindow) {
    onMain(^{
        NSWindow *w = (NSWindow *)nsWindow;
        w.alphaValue = 1;
        w.ignoresMouseEvents = NO;
    });
}

@interface DSSource : NSObject <NSDraggingSource> {
@public
    NSWindow *panel; // not retained: Wails keeps the panel until the process quits
    int leaveVariant;
    dispatch_semaphore_t done;
    atomic_bool began;
    // Main thread only, except result, which is read after done is signalled.
    BOOL moved, left, ended, gaveUp;
    double beganAt;
    NSDragOperation result;
}
@end

@implementation DSSource
- (NSDragOperation)draggingSession:(NSDraggingSession *)s sourceOperationMaskForDraggingContext:(NSDraggingContext)c {
    return c == NSDraggingContextOutsideApplication ? NSDragOperationCopy : NSDragOperationNone;
}
- (BOOL)ignoreModifierKeysForDraggingSession:(NSDraggingSession *)s { return YES; }
- (void)draggingSession:(NSDraggingSession *)s willBeginAtPoint:(NSPoint)p {
    beganAt = now();
    atomic_store(&began, true);
    L(@"willBegin at %.0f,%.0f%@", p.x, p.y, gaveUp ? @" (late: already given up)" : @"");
}
- (void)draggingSession:(NSDraggingSession *)s movedToPoint:(NSPoint)p {
    if (!moved) {
        moved = YES;
        L(@"first move at %.0f,%.0f", p.x, p.y);
    }
    if (left || gaveUp || NSPointInRect(p, panel.frame)) return;
    left = YES;
    @try {
        switch (leaveVariant) {
        case DSLeaveOrderOut: [panel orderOut:nil]; break;
        case DSLeaveTransparent: panel.alphaValue = 0; panel.ignoresMouseEvents = YES; break;
        }
        L(@"left the panel at %.0f,%.0f: %@", p.x, p.y,
          leaveVariant == DSLeaveOrderOut ? @"ordered out" : leaveVariant == DSLeaveTransparent ? @"made transparent" : @"stays visible");
    } @catch (NSException *e) {
        L(@"left the panel: exception %@: %@", e.name, e.reason);
    }
}
- (void)draggingSession:(NSDraggingSession *)s endedAtPoint:(NSPoint)p operation:(NSDragOperation)op {
    L(@"ended at %.0f,%.0f operation=%lu (%@) after %.0f ms%@", p.x, p.y, (unsigned long)op,
      op == NSDragOperationNone ? @"none: cancelled or refused" : @"accepted", (now() - beganAt) * 1000,
      gaveUp ? @" (late: already given up)" : @"");
    result = op;
    ended = YES;
    dispatch_semaphore_signal(done);
}
@end

// First frame of a GIF; nil for anything else (the caller uses the file icon). Not on the main thread.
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

// Creates an event object for beginDraggingSession, or picks a stored one. Nothing is ever posted.
static NSEvent *dragEvent(NSWindow *w, int variant, NSEvent *current) {
    if (variant == DSEventMouseDown) return lastMouseDown.window == w ? lastMouseDown : nil;
    if (variant == DSEventCurrent) {
        BOOL press = current.type == NSEventTypeLeftMouseDown || current.type == NSEventTypeLeftMouseDragged;
        return press && current.window == w ? current : nil;
    }
    return [NSEvent mouseEventWithType:NSEventTypeLeftMouseDragged
                              location:w.mouseLocationOutsideOfEventStream
                         modifierFlags:0
                             timestamp:now()
                          windowNumber:w.windowNumber
                               context:nil
                           eventNumber:0
                            clickCount:1
                              pressure:1.0];
}

// Main thread. -1 = the session was asked for; anything else is the final result.
static int startDrag(DSSource *src, NSString *path, NSImage *image, int requested, int variant, double asked) {
    NSWindow *w = src->panel;
    NSUInteger buttons = NSEvent.pressedMouseButtons;
    NSEvent *current = NSApp.currentEvent;
    L(@"start: hop=%.0fms buttons=%lu cgLeftDown=%d mouseDowns=%d (at request %d) currentEvent=%lu appActive=%d "
      @"panelKey=%d panelVisible=%d pointerInPanel=%d frontmost=%@",
      (now() - asked) * 1000, (unsigned long)buttons,
      CGEventSourceButtonState(kCGEventSourceStateCombinedSessionState, kCGMouseButtonLeft), dsMouseDowns(), requested,
      (unsigned long)current.type, NSApp.isActive, w.isKeyWindow, w.isVisible,
      NSPointInRect(NSEvent.mouseLocation, w.frame), NSWorkspace.sharedWorkspace.frontmostApplication.bundleIdentifier);
    if (!(buttons & 1) || dsMouseDowns() != requested) return DSReleased;
    if (!w.isVisible) return DSHidden;

    NSEvent *event = dragEvent(w, variant, current);
    NSView *view = w.contentView;
    if (event == nil || view == nil) {
        L(@"start: no usable event for this variant");
        return DSFailed;
    }
    NSPoint at = event.locationInWindow;
    L(@"start: event type=%lu location=%.0f,%.0f windowNumber=%ld age=%.0fms", (unsigned long)event.type, at.x, at.y,
      (long)event.windowNumber, (now() - event.timestamp) * 1000);

    if (image == nil) image = [NSWorkspace.sharedWorkspace iconForFile:path];
    NSSize size = image.size;
    CGFloat longest = MAX(size.width, size.height);
    if (longest <= 0) {
        L(@"start: empty drag image");
        return DSFailed;
    }
    size = NSMakeSize(size.width * 96 / longest, size.height * 96 / longest);
    NSPoint p = [view convertPoint:at fromView:nil];
    NSDraggingItem *item = [[[NSDraggingItem alloc] initWithPasteboardWriter:[NSURL fileURLWithPath:path]] autorelease];
    [item setDraggingFrame:NSMakeRect(p.x - size.width / 2, p.y - size.height / 2, size.width, size.height) contents:image];
    NSDraggingSession *session = [view beginDraggingSessionWithItems:@[item] event:event source:src];
    L(@"start: session=%@", session ? @"yes" : @"nil");
    return session ? -1 : DSFailed;
}

// Blocks its (non-main) caller until the drag has ended or is given up.
int dsDrag(void *nsWindow, const char *cpath, int requested, int eventVariant, int leaveVariant) {
    @autoreleasepool {
        NSString *path = [NSString stringWithUTF8String:cpath];
        if (path == nil || ![NSFileManager.defaultManager fileExistsAtPath:path]) {
            L(@"start: the file is missing");
            return DSFailed;
        }
        double t = now();
        NSImage *image = firstFrame(path);
        L(@"drag image: %@ in %.0f ms", image ? @"first frame" : @"file icon", (now() - t) * 1000);

        // Never released: AppKit may still message a source after its session has been given up on.
        DSSource *src = [[DSSource alloc] init];
        src->panel = (NSWindow *)nsWindow;
        src->leaveVariant = leaveVariant;
        src->done = dispatch_semaphore_create(0);

        __block int started = DSFailed;
        double asked = now();
        onMain(^{ @autoreleasepool {
            @try {
                started = startDrag(src, path, image, requested, eventVariant, asked);
            } @catch (NSException *e) {
                L(@"start: exception %@: %@", e.name, e.reason);
                started = DSFailed;
            }
            if (started != -1) src->gaveUp = YES;
        }});
        if (started != -1) return started;

        // A session that never begins or never reports its end is given up once the button has been up
        // for a while (1 s, or 10 s once begun: a slow target or the slide back), and after 5 minutes.
        double begin = now(), upSince = 0;
        BOOL warned = NO;
        while (dispatch_semaphore_wait(src->done, dispatch_time(DISPATCH_TIME_NOW, 250 * NSEC_PER_MSEC)) != 0) {
            __block BOOL down = NO;
            onMain(^{ down = NSEvent.pressedMouseButtons & 1; });
            BOOL began = atomic_load(&src->began);
            if (!began && !warned && now() - begin > 1) {
                warned = YES;
                L(@"no willBegin 1 s after the start (button down=%d)", down);
            }
            if (down) upSince = 0;
            else if (upSince == 0) upSince = now();
            if ((upSince > 0 && now() - upSince > (began ? 10 : 1)) || now() - begin > 300) {
                onMain(^{ src->gaveUp = !src->ended; });
                if (src->gaveUp) {
                    L(@"gave up: began=%d, no end reported", began);
                    return DSFailed;
                }
            }
        }
        return src->result == NSDragOperationNone ? DSCancelled : DSDropped;
    }
}
