package services

import (
	"context"
	"time"

	"gifsmith/internal/library"
	"gifsmith/internal/provider"
	"gifsmith/internal/search"
)

// RecentCopyError is a stub.
type RecentCopyError struct {
	Provider      provider.ID `json:"provider"`
	ID            string      `json:"id"`
	Kind          string      `json:"kind"`
	Status        int         `json:"status,omitempty"`
	RetryAfterSec int         `json:"retryAfterSec,omitempty"`
}

// RecentCopier is a stub.
type RecentCopier struct {
	Snapshot func() library.Snapshot
	Details  func(ctx context.Context, p string, ids []string) (search.Found, error)
	Actions  *ActionService
	Status   func(text string, clearAfter time.Duration)
	Fail     func(RecentCopyError)
}

// Copy is a stub.
func (c *RecentCopier) Copy(context.Context, string) {}
