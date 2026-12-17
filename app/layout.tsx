import type { Metadata } from "next";
import { ClerkProvider } from "@clerk/nextjs";
import Providers from "./providers";
import "./globals.css";
export const metadata:Metadata={title:"LendLoop | Share more, buy less",description:"A neighborhood tool lending board."};
export default function RootLayout({children}:{children:React.ReactNode}){
  return <ClerkProvider><html lang="en"><body><Providers>{children}</Providers></body></html></ClerkProvider>;
}
