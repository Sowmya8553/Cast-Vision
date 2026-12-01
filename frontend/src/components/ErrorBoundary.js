import React from "react";

/** Catches any rendering error below it and shows a friendly screen instead of a blank page. */
export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, info) {
    console.error("CastVision UI error:", error, info);
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <div className="min-h-screen bg-slate-900 text-white flex items-center justify-center p-6">
        <div className="max-w-md text-center bg-slate-800 border border-slate-700 rounded-2xl p-8">
          <h1 className="text-2xl font-bold mb-2">Something went wrong</h1>
          <p className="text-slate-300 mb-6">
            The page hit an unexpected problem. Reloading usually fixes it.
          </p>
          <button
            onClick={() => window.location.assign("/")}
            className="px-5 py-2 rounded-lg bg-teal-400 text-slate-900 font-semibold hover:bg-teal-300"
          >
            Back to home
          </button>
        </div>
      </div>
    );
  }
}
