# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Development Commands

### Essential Development Commands
- `pnpm start` - Run the main application (app-main) in development mode
- `pnpm run build:all` - Build all projects in order: lib-ui → lib-core → app-main
- `pnpm run test` - Run tests for the main application
- `pnpm run story` - Start Storybook for UI component development
- `pnpm run build-story` - Build Storybook documentation

### Development with Watch Mode
- `npm run watch` - Watch app-main for changes and rebuild
- `npm run watch:ui` - Watch lib-ui for changes and rebuild
- `npm run watch:core` - Watch lib-core for changes and rebuild

### Testing Commands
- `ng test app-main` - Run tests for main application
- `ng test lib-ui` - Run tests for UI library
- `ng test lib-core` - Run tests for core library

## Architecture Overview

### Monorepo Structure
This workspace uses Angular's native monorepo approach with three main projects:

1. **app-main** (prefix: `app`) - Main application containing:
   - Dashboard component
   - State Directory (UNS) with tree visualization
   - Position Engine functionality
   - NgRx Signal Store integration

2. **lib-ui** (prefix: `lib`) - Reusable UI components:
   - Angular Material wrapper components
   - NestedTree1 component for interactive tree data
   - VerticalSplit layout component
   - Storybook integration for component documentation

3. **lib-core** (prefix: `lib`) - Core business logic:
   - Non-component, reusable frontend utilities
   - Shared services and business logic

### Technology Stack
- **Angular 20.1.4** with standalone components
- **TypeScript 5.8.2** with strict mode
- **SCSS** for styling
- **@ngrx/signals 20.0.1** for modern signal-based state management
- **Angular Material 20.1.5** for UI components
- **Jasmine + Karma** for testing
- **PNPM** for package management

### State Management
Recently migrated to NgRx Signals for reactive state management:
- Signal stores manage component state
- Direct store injection (removed state service)
- Modern reactive patterns throughout

### Key Features
- **UNS (Unified Namespace)** - State directory with hierarchical tree data
- **Interactive Tree Components** - Nested tree with drag-drop support
- **Geospatial Data Management** - Location tracking and positioning functionality

## Build Order and Dependencies

When building the entire workspace, projects must be built in this order:
1. `lib-ui` - UI components library
2. `lib-core` - Core business logic
3. `app-main` - Main application

This order ensures proper dependency resolution.

## Component Development

### Storybook Integration
- UI components are documented and developed using Storybook
- Run `npm run story` to start Storybook on port 6006
- Accessible at `http://localhost:6006`

### Angular Schematics
- NgRx schematics are configured for generating signal stores
- Use `ng generate @ngrx/signal-store` to create new signal stores

## Configuration

### Angular CLI Configuration
- Package manager: PNPM
- Default component style: SCSS
- NgRx schematics enabled

### TypeScript Configuration
- Path mappings configured for library imports
- Strict mode enabled
- Angular strict templates enabled

### Testing Setup
- Jasmine framework with Karma runner
- Component testing setup for standalone components
- Library-specific test configurations

### Playwright Testing
- **Do not launch Playwright to test unless the user explicitly asks for it**
- If a Playwright test is needed, switch to the `glm-5.3-flash[1m]` model first
- If unsure how to switch to that model, **stop and ask the user to switch manually**

## HTTP Service Architecture

### Service Pattern for API Integration
This project uses a dedicated HTTP service pattern for separating API concerns from business logic:

**Structure:**
- **HTTP Service Layer** (e.g., `state-directory.http.ts`): Handles all API calls, error handling, and HTTP concerns
- **Business Logic Service** (e.g., `state-directory.service.ts`): Manages application state and business rules
- **Signal-Based State Management**: Reactive state updates using Angular signals

**HTTP Service Features:**
- Signal-based reactive state management (loading, error, data)
- Comprehensive error handling with network status detection
- Automatic loading state management
- Centralized API endpoint configuration
- RxJS operators for data transformation

**Integration Pattern:**
```typescript
@Injectable({ providedIn: 'root' })
export class BusinessLogicService {
  private httpService = inject(HttpService);
  // Business logic uses httpService methods
}
```

### Proxy Configuration
- Local development proxies `/api/*` requests to `https://localhost:5001` (.NET Core WebAPI)
- `/hubs/*` (SignalR) goes to the same backend with `ws: true` for the WebSocket upgrade
- Configuration in `proxy.config.json` and `angular.json`
- Applied automatically with `pnpm start`

### Real-Time Point Updates (SignalR)
- Backend hub at `{apiBaseUrl}/hubs/data-points`, anonymous, pure broadcast (no client-to-server calls)
- `DataPointUpdatesHubService` (`api/data-point-updates/data-point-updates.hub.ts`) wraps `@microsoft/signalr`
- Exposes `state` (connecting/connected/reconnecting/disconnected), `updates$` (`ReceivePointUpdate`) and `connected$`
- `PointListHttpService.applyUpdate()` overlays a pushed value onto the loaded list (by `pointId`, or by `(groupId, pointName)` when `pointId` is absent)
- The state-directory page's **Live** button starts/stops the connection

### HttpClient Configuration
- Standalone applications require `provideHttpClient()` in `app.config.ts`
- Automatic dependency injection setup
- Support for interceptors and custom configurations

## Development Workflow

### Current Work: State Directory Forms
- **Branch**: `node-form--http-svc`
- **Status**: HTTP service layer complete, implementing forms next
- **Files**: `design-notes.md` contains detailed implementation plan
- **API**: .NET Core WebAPI backend with REST endpoints

### Design Documentation
- `design-notes.md` contains comprehensive implementation plans
- Task breakdown with progress tracking
- Architecture diagrams and component relationships
- API specifications and data structure definitions