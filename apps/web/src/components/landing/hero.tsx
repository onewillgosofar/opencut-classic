"use client";

import { Button } from "../ui/button";
import { ArrowRight } from "lucide-react";
import Image from "next/image";
import { Handlebars } from "./handlebars";
import Link from "next/link";

export function Hero() {
	return (
		<div className="flex min-h-[calc(100svh-4.5rem)] flex-col items-center justify-between px-4 text-center">
			<Image
				className="absolute top-0 left-0 -z-50 size-full object-cover opacity-85 invert dark:invert-0"
				src="/landing-page-dark.png"
				height={1903.5}
				width={1269}
				alt="OpenCut video editor landing page background"
			/>
			<div className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center">
				<div className="inline-block text-4xl font-bold tracking-tighter md:text-[4rem]">
					<h1>The open source</h1>
					<Handlebars>Video editor</Handlebars>
				</div>

				<p className="text-muted-foreground mx-auto mt-10 max-w-xl text-base font-light tracking-wide sm:text-xl">
					Upload one song, perfect its lyrics once, then turn any stock footage
					into a timed lyric video.
				</p>

				<div className="mt-8 flex flex-wrap justify-center gap-3">
					<Link href="/create">
						<Button type="submit" size="lg" className="h-11 text-base">
							Create lyric video
							<ArrowRight className="ml-0.5" />
						</Button>
					</Link>
					<Link href="/projects">
						<Button size="lg" className="h-11 text-base" variant="outline">
							Open advanced Studio
						</Button>
					</Link>
				</div>
			</div>
		</div>
	);
}
