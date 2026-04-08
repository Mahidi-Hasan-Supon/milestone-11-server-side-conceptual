// import dotenv from "dotenv";

const admin = require('firebase-admin');
const express = require('express')
const cors = require('cors')
const app = express()
const port = process.env.PORT || 5000
app.use(cors({origin:['http://localhost:5173'],credentials:true}))
app.use(express.json())

app.get('/', (req, res) => {
  res.send('Hello World!')
})

// firebase admin 1st comment 2nd ta last e ante hobe deploy er jonno vercel

// const admin = require("firebase-admin");
// const serviceAccount = require("./react-hook-auth-firebase-admin.json");
// const serviceAccount = require("./firebase-admin-key.json");

// middleware 
const dotenv = require('dotenv');
dotenv.config();

const decoded =Buffer.from(process.env.FB_SECRET_KEY,'base64').toString('utf8')
const serviceAccount = JSON.parse(decoded);



admin.initializeApp({
  credential: admin.credential.cert(serviceAccount)
});



// stripe secret key
const stripe = require('stripe')(process.env.STRIP_SECRET_KEY)



// jwt middlewares
const verifyJWT = async (req, res, next) => {
  const token = req?.headers?.authorization?.split(' ')[1]
  console.log(token)
  if (!token) return res.status(401).send({ message: 'Unauthorized Access!' })
  try {
    const decoded = await admin.auth().verifyIdToken(token)
    req.tokenEmail = decoded.email
    console.log(decoded)
    next()
  } catch (err) {
    console.log(err)
    return res.status(401).send({ message: 'Unauthorized Access!', err })
  }
}




// mongodb
const { MongoClient, ServerApiVersion, ObjectId } = require('mongodb');
const { default: Stripe } = require('stripe')
const { getMachineLearning } = require('firebase-admin/machine-learning')
const uri =process.env.URI
console.log(uri);
// Create a MongoClient with a MongoClientOptions object to set the Stable API version
const client = new MongoClient(uri, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  }
});

async function run() {
  try {
    const db = client.db('plantsDB')
    const plantsCollection = db.collection('plants')
    const ordersCollection = db.collection('orders')
    // role mentan er jonno
    const usersCollection = db.collection('users')
    // seller request patanor collection
    const sellerRequestsCollection = db.collection('sellerRequests')


    // admin middle ware 
    const verifyADMIN =async (req,res,next)=>{
      const email = req.tokenEmail 
      const user = await usersCollection.findOne({email})
      if(user?.role !== 'admin')
       return res.status(403).send({message:'admin only actions' , role:user?.role})

      next()
    }
    const verifySELLER =async (req,res,next)=>{
      const email = req.tokenEmail 
      const user = await usersCollection.findOne({email})
      if(user?.role !== 'admin')
       return res.status(403).send({message:'seller only actions' , role:user?.role})

      next()
    }

    // plants data post insertone / save data in db
    app.post('/plants',verifyJWT , verifySELLER, async(req,res)=>{
      const plantData = req.body 
      const result = await plantsCollection.insertOne(plantData)
      res.send(result)
    })
    // plants data pural get / get all data
    app.get('/plants',async(req,res)=>{
      const result = await plantsCollection.find().toArray()
      res.send(result)
    }) 
    // plants data one get
    app.get('/plant/:id',async(req,res)=>{
      const id = req.params.id 
      const query = {_id:new ObjectId(id)}
      const result = await plantsCollection.findOne(query)
 
      res.send(result)
    }) 

    
    // strip session 
    app.post('/create-checkout-session', async (req, res) =>{
    const paymentInfo= req.body 
    console.log(paymentInfo);
      const session = await stripe.checkout.sessions.create({
         success_url: 'https://example.com/success',
          line_items: [
    {
      price_data: {
          currency: 'usd',
         product_data:{
          name:paymentInfo?.name,
          description:paymentInfo?.Description,
          images:[paymentInfo?.image]
         },
          unit_amount:paymentInfo?.price * 100  
        },
      quantity:2,
    },
  ],
     customer_email:paymentInfo?.customer?.email,
     mode: 'payment',
    metadata:{
    plantId:paymentInfo?.plantId,
    customer:paymentInfo?.customer.email
    },
    success_url:`${process.env.CLIENT_URL}/success-payment?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url:`${process.env.CLIENT_URL}/plant/${paymentInfo?.plantId}`,
    })
    res.send({url:session.url})
  })
  // success payment
  app.post('/payment-success',async(req,res)=>{
    const {sessionId} = req.body
    const session = await stripe.checkout.sessions.retrieve(sessionId)
    console.log(session);
    const plant = await plantsCollection.findOne({_id:new ObjectId(session.metadata.plantId)})
    const order = await ordersCollection.findOne({transactionId: session.payment_intent})
    if(session.status === 'complete' && plant && !order){
      const orderInfo = {
        plantId: session.metadata.plantId ,
        transactionId: session.payment_intent ,
        customer: session.metadata.customer ,
        status: 'pending',
        seller: plant.seller ,
        name: plant.name, 
        category:plant.category , 
        quantity: 1 ,
        price: session.amount_total / 100,
        image: plant?.image
      }
      const result = await ordersCollection.insertOne(orderInfo)
      // res.send(result)
      // quantity update 
      await plantsCollection.updateOne({_id:new ObjectId(session.metadata.plantId)}, {$inc:{quantity:-1}})
      return res.send({transactionId: session.payment_intent , order:result.insertedId})
    }
    res.send(
      {transactionId: session.payment_intent , order:order._id}
    )
  })
 
  
  // get the my order email 
  app.get('/my-orders' ,verifyJWT , async(req , res)=>{
    const result = await ordersCollection.find({customer:req.tokenEmail}).toArray()
    res.send(result)
  })
  // first time email papwer  jonno eta korte hobe
  // app.get('/my-orders/:email' , async(req , res)=>{
  //   const email = req.params.email
  //   const result = await ordersCollection.find({customer:email}).toArray()
  //   res.send(result)
  // })
  // get the seller email 
  app.get('/manage-orders/:email' ,verifyJWT , verifySELLER, async(req , res)=>{
    const email = req.params.email
    const result = await ordersCollection.find({'seller.email':email}).toArray()
    res.send(result)
  })
  // get the my inventory email 
  app.get('/my-inventory/:email' , verifyJWT , verifySELLER,  async(req , res)=>{
    const email = req.params.email
    const result = await plantsCollection.find({'seller.email':email}).toArray()
    res.send(result)
  })



  // user update or post data
  app.post('/users', async(req,res)=>{
    const userData = req.body 

    // user role set
    userData.created_at = new Date().toISOString()
    userData.last_loggedIn = new Date().toISOString()
    // role inisially 
    userData.role = 'customer'
    const query = {
      email: userData.email
    }
    // userexisting 
    const alreadyExisting = await usersCollection.findOne(query)
    console.log('user already exist' , !!alreadyExisting)
     if(alreadyExisting){
      console.log('uploading user data');
      const result = await usersCollection.updateOne(query,{$set:{
        last_loggedIn:new Date().toISOString()
      }})
      return res.send(result)
     }
     
     console.log('saving new user data');
    const result = await usersCollection.insertOne(userData)
    res.send(result)
    
    
  })


  // user's role set 
  app.get('/user/role' ,verifyJWT, async(req,res)=>{
    console.log(req.tokenEmail);
    const result = await usersCollection.findOne({email:req.tokenEmail}) 
    res.send({role:result?.role})
  })
  /* first time hisabe bujar jonno eta 
  korte paro*/
  // app.get('/user/role/:email' ,verifyJWT, async(req,res)=>{
  //   console.log(req.tokenEmail);
  //   const email = req.params.email 
  //   const result = await usersCollection.findOne({email}) 
  //   console.log(result);
  //   res.send({role:result?.role})
  // })

  // manage users e sob gula users get admin page e 
    app.get('/users' ,verifyJWT ,verifyADMIN , async(req , res)=>{
      //2nd users admin email ta na pawer jonno $ne use and tokenemail
      const adminEmail = req.tokenEmail
      const result = await usersCollection.find({email:{$ne:adminEmail}}).toArray()
      res.send(result)
    })
    // 1st sob gula users dekhanor jonno eta korsi
    // app.get('/users' ,verifyJWT , async(req , res)=>{
  
    //   const result = await usersCollection.find().toArray()
    //   res.send(result)
    // })


  // become a seller request/post 
  app.post('/become-seller' , verifyJWT,async(req,res)=>{
    const email = req.tokenEmail
    const alreadyExist = await sellerRequestsCollection.findOne({email})
    if(alreadyExist)
      return res.status(409).send({message:'already requested!!please wait'})
    const result = await sellerRequestsCollection.insertOne({email})
    res.send(result)
  })

  // get seller request
    app.get('/seller-request' ,verifyJWT ,verifyADMIN, async(req , res)=>{
    const result = await sellerRequestsCollection.find().toArray()
    res.send(result)
  })


  


//show in seller page & update seller and accept the seller request  
app.patch('/accept-seller' , verifyJWT,async(req,res)=>{
  const {email , role } = req.body 
  const result = await usersCollection.updateOne({email} , {$set:{role}})
  await sellerRequestsCollection.deleteOne({email})
  res.send(result)
})



  // update user role 
  app.patch('/update-role' , verifyJWT ,verifyADMIN, async(req,res)=>{
    const {email , role} = req.body 
    const result = await usersCollection.updateOne({email} , {$set:{role}})
    res.send(result)
  })


    // Connect the client to the server	(optional starting in v4.7)
    // await client.connect();
    // // Send a ping to confirm a successful connection
    // await client.db("admin").command({ ping: 1 });
    // console.log("My server side 5000 is connected");
  } finally {
    // Ensures that the client will close when you finish/error
    // await client.close();
  }
}
run().catch(console.dir);




app.listen(port, () => {
  console.log(`Example app listening on port ${port}`)
})

