'use client'
import { useState } from "react"
import { createClient } from '@/lib/supabase/client'
import { useRouter } from "next/navigation"
import { Input } from "@/components/ui/input"
import { Card, CardContent, CardFooter, CardHeader, CardTitle} from "@/components/ui/card"
import { Label } from "@/components/ui/label"
import { Button } from "@/components/ui/button"
import Link from "next/link"

type Mode = "signin" | "signup"

//function handler
async function handlerRequest(email: string, password: string, mode: Mode) {
    const supabase = await createClient()

    if (mode === "signin") {
        return await supabase.auth.signInWithPassword({ email, password })
    }

    return await supabase.auth.signUp({ email, password})
}

//export function
export default function AuthForm({mode} : { mode: Mode}) {
    const [email, setEmail] = useState("")
    const [password, setPassword] = useState("")
    const [loading, setLoading] = useState<boolean>(false)
    const [message, setMessage] = useState<{ type: "error" | "success"; text: string} | null>(null)
    const router = useRouter()
   
    // one place for mode: sign-in | sign-up, used throughout jsx
    const isSignin = mode === "signin"

    async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
        e.preventDefault()
        setMessage(null)

        if(!email || !password) {
            setMessage({ type: "error", text: "Please fill out all fields"})
            return
        }

        setLoading(true)

        try {
            const { data, error } = await handlerRequest(email, password, mode)

            if (error) {
                setMessage({type: "error", text: error.message})
                return
            }

            if (mode === "signup" && !data.session) {
                setMessage({type: "success", text: "Check your email to confirm your account."})
                return
            }

            router.push("/workouts")
            router.refresh()
        } catch (err) {
            console.error(err)
            setMessage({ type: "error", text: "Something went wrong, please try again."})
        } finally {
            setLoading(false)
        }
        

    }

    return(
        <Card>
            <CardHeader>
                <CardTitle>{isSignin ? "Sign-in" : "Sign-up"}</CardTitle>
            </CardHeader>

            <form onSubmit={onSubmit}>
                <CardContent className="flex flex-col gap-4">
                    <div className="flex flex-col gap-2">
                        <Label htmlFor="email">Email</Label>
                        <Input 
                            type="email" 
                            id="email" 
                            value={email} 
                            onChange={(e) => setEmail(e.target.value)}
                            required
                            autoComplete="email"
                        />
                    </div>
                    <div className="flex flex-col gap-2">
                        <Label htmlFor="password">Password</Label>
                        <Input 
                            type="password" 
                            id="password" 
                            value={password} 
                            onChange={(e) => setPassword(e.target.value)}
                            required
                            autoComplete={isSignin ? "current-password" : "new-password"}
                        />
                    </div>

                    {message && (
                        <p className={message.type === "error" ? "text-red-500": "text-green-600"}>
                            {message.text}
                        </p>
                    )}

                
                </CardContent>
                <CardFooter className="mt-4">
                    <Button type="submit" disabled={loading}>
                        {loading ? "Loading..." : isSignin ? "Sign-in" : "Sign-up"}
                    </Button>

                    {isSignin ? (
                        <Link href="/signup" className="text-sm underline">
                            Need an account? Sign up
                        </Link>
                    ) : (
                        <Link href="/login" className="text-sm underline">
                            Already have an account? Sign in
                        </Link>
                    )}
                </CardFooter>
            </form>
        </Card>
    )
}