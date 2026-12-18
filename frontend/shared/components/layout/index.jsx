import React from "react";
export function Header({ sticky = false, ...props }) {
  return (
    <header
      className={
        (sticky ? "sticky top-0 z-20 " : "") + "border-b border-line bg-white"
      }
      {...props}
    />
  );
}
export function Section({ className = "", ...props }) {
  return <section className={"panel " + className} {...props} />;
}
