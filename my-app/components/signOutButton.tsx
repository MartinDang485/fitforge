'use client'
import { useState } from "react"
import { createClient } from '@/lib/supabase/client'
import { useRouter } from "next/navigation"
import { Input } from "@/components/ui/input"
import { Card, CardContent, CardFooter, CardHeader, CardTitle} from "@/components/ui/card"
import { Label } from "@/components/ui/label"
import { Button } from "@/components/ui/button"
import Link from "next/link"

async function handlerRequest() {
   const supabase = createClient()

   return await supabase.auth.signOut()
}


export default function SignOutButton() {
    const [loading, setLoading] = useState<boolean>(false)
    const [message, setMessage] = useState<{text: string} | null>(null)
    const router = useRouter()

    async function handleSignOut() {
        setMessage(null)
        setLoading(true)

        try {
            const { error } = await handlerRequest()

            if (error) {
                setMessage({text: error.message})
                return
            }

            router.push("/login")
            router.refresh()
        } catch (err) {
            console.error(err)
            setMessage({text: "Something went wrong, please try again."})
        } finally {
            setLoading(false)
        }
    }

    return (
        <div>
            <Button type="button" disabled={loading} onClick={handleSignOut}>Sign Out</Button>
            
            {message && (
                <p className="text-red-500">
                    {message.text}
                </p>
            )}
        </div>
    )
}